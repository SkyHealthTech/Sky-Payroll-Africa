#!/usr/bin/env node
/**
 * Backfill / key-rotation tool for application-level encrypted payroll fields.
 *
 * Encrypts existing plaintext SINs, employee and organization bank details,
 * employer-debit snapshots, and CRA payroll account numbers in place. Safe to
 * re-run: values that already look like `v1:` ciphertext are skipped, so a
 * second run is a no-op. Never prints a field value.
 *
 * Usage (from the repo root, or from apps/web):
 *
 *   node apps/web/scripts/backfill-field-encryption.mjs            # dry run
 *   node apps/web/scripts/backfill-field-encryption.mjs --apply    # write
 *
 *   # Key rotation: new key in PAYROLL_ENCRYPTION_KEY, old key in
 *   # PAYROLL_ENCRYPTION_KEY_PREVIOUS, then re-encrypt every value under the
 *   # new key:
 *   node apps/web/scripts/backfill-field-encryption.mjs --reencrypt --apply
 *
 * Options:
 *   --dry-run            Report what would change (default)
 *   --apply              Write the encrypted values
 *   --reencrypt          Re-encrypt already-encrypted values with the current
 *                        key (rotation). Requires the old key in
 *                        PAYROLL_ENCRYPTION_KEY_PREVIOUS.
 *   --only=a,b           Limit to these tables (employees, organizations,
 *                        employer_debits)
 *   --batch=500          Rows fetched per page (default 500)
 *   --env=PATH           Load env vars from PATH (default: apps/web/.env.local)
 *   --help               Show this help
 *
 * Note: `--env` (not `--env-file`) because Node 22+ itself consumes
 * `--env-file` even when it appears after the script path.
 *
 * Required environment:
 *   NEXT_PUBLIC_SUPABASE_URL       Supabase project URL
 *   SUPABASE_SERVICE_ROLE_KEY      service-role key (bypasses RLS; server only)
 *   PAYROLL_ENCRYPTION_KEY         32-byte key, base64/base64url or hex
 *   PAYROLL_ENCRYPTION_KEY_PREVIOUS  optional, comma-separated old keys
 *
 * See docs/field-encryption.md for deployment order and rotation steps.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  FieldEncryptionError,
  decryptField,
  describeEncryption,
  encryptField,
  isEncryptedField,
} from "../lib/crypto/field-encryption-core.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));

/** Tables/columns covered by field encryption. */
const TARGETS = [
  {
    table: "employees",
    idColumn: "id",
    columns: ["sin", "eft_institution", "eft_transit", "eft_account"],
  },
  {
    table: "organizations",
    idColumn: "id",
    columns: ["eft_institution", "eft_transit", "eft_account", "cra_payroll_account"],
  },
  {
    table: "employer_debits",
    idColumn: "id",
    columns: ["bank_institution", "bank_transit", "bank_account"],
  },
];

class HttpError extends Error {
  constructor(method, path, status, body) {
    super(`PostgREST ${method} ${path} failed with HTTP ${status}: ${body.slice(0, 300)}`);
    this.name = "HttpError";
    this.status = status;
  }
}

// ── CLI ──────────────────────────────────────────────────────────────────────

function parseArgs(argv) {
  /** @type {{ apply: boolean, reencrypt: boolean, help: boolean, only: string[] | null, batch: number, envFile: string }} */
  const options = {
    apply: false,
    reencrypt: false,
    help: false,
    only: null,
    batch: 500,
    envFile: resolve(scriptDir, "../.env.local"),
  };

  for (const arg of argv) {
    if (arg === "--apply") options.apply = true;
    else if (arg === "--dry-run") options.apply = false;
    else if (arg === "--reencrypt") options.reencrypt = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("--only=")) {
      options.only = arg.slice("--only=".length).split(",").map((s) => s.trim()).filter(Boolean);
    } else if (arg.startsWith("--batch=")) {
      const parsed = Number(arg.slice("--batch=".length));
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
        fatal(`--batch must be an integer between 1 and 1000 (got "${arg.slice("--batch=".length)}")`);
      }
      options.batch = parsed;
    } else if (arg.startsWith("--env=")) {
      options.envFile = resolve(process.cwd(), arg.slice("--env=".length));
    } else {
      fatal(`Unknown argument: ${arg}\nRun with --help for usage.`);
    }
  }

  return options;
}

function usage() {
  console.log(`Backfill field encryption (AES-256-GCM) for Sky Payroll.

Usage:
  node apps/web/scripts/backfill-field-encryption.mjs [--apply] [options]

Options:
  --dry-run            Report what would change (default)
  --apply              Write encrypted values
  --reencrypt          Re-encrypt existing ciphertext with the current key
                       (key rotation; also requires PAYROLL_ENCRYPTION_KEY_PREVIOUS)
  --only=a,b           Limit to tables: employees, organizations, employer_debits
  --batch=500          Rows per page (1-1000)
  --env=PATH           Env file to load (default: apps/web/.env.local)
  --help               Show this help

Environment:
  NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
  PAYROLL_ENCRYPTION_KEY, optionally PAYROLL_ENCRYPTION_KEY_PREVIOUS

Fields encrypted:
  employees.sin, employees.eft_institution, employees.eft_transit, employees.eft_account
  organizations.eft_institution, organizations.eft_transit, organizations.eft_account,
  organizations.cra_payroll_account
  employer_debits.bank_institution, employer_debits.bank_transit, employer_debits.bank_account

Nothing is printed except table/column counts and secret-free key metadata.`);
}

function fatal(message) {
  console.error(message);
  process.exit(2);
}

/**
 * Minimal .env parser. Real environment variables always win; values are
 * never logged.
 */
function loadEnvFile(path) {
  if (!existsSync(path)) return false;
  const text = readFileSync(path, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const equals = line.indexOf("=");
    if (equals === -1) continue;
    const key = line.slice(0, equals).trim();
    if (!key || Object.prototype.hasOwnProperty.call(process.env, key)) continue;
    let value = line.slice(equals + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
  return true;
}

// ── HTTP ────────────────────────────────────────────────────────────────────

function createRestClient(projectUrl, serviceRoleKey) {
  const base = projectUrl.replace(/\/+$/, "");
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    Accept: "application/json",
  };

  async function request(method, path, { body, extraHeaders } = {}) {
    const response = await fetch(`${base}/rest/v1/${path}`, {
      method,
      headers: {
        ...headers,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(extraHeaders ?? {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new HttpError(method, path.split("?")[0], response.status, text);
    }
    return response;
  }

  return {
    async selectPage(table, idColumn, columns, limit, offset) {
      const select = [idColumn, ...columns].join(",");
      const query = `${table}?select=${select}&order=${idColumn}.asc&limit=${limit}&offset=${offset}`;
      const response = await request("GET", query);
      return response.json();
    },
    async patchRow(table, idColumn, id, values) {
      const query = `${table}?${idColumn}=eq.${encodeURIComponent(id)}`;
      await request("PATCH", query, {
        body: values,
        extraHeaders: { Prefer: "return=minimal" },
      });
    },
  };
}

// ── Reporting ───────────────────────────────────────────────────────────────

function emptyStats() {
  return {
    scanned: 0,
    empty: 0,
    alreadyEncrypted: 0,
    encrypted: 0,
    reencrypted: 0,
    pending: 0,
    failed: 0,
  };
}

function pad(value, width) {
  const text = String(value);
  return text.length >= width ? text : text + " ".repeat(width - text.length);
}

function printSummary(summary, options) {
  console.log("");
  console.log(
    `${pad("Table", 18)}${pad("Column", 22)}${pad("Scanned", 9)}${pad("Empty", 7)}` +
    `${pad("Already", 9)}${pad(options.apply ? "Encrypted" : "To encrypt", 12)}` +
    `${pad("Re-encrypted", 14)}${pad("Failed", 8)}`,
  );
  console.log("-".repeat(18 + 22 + 9 + 7 + 9 + 12 + 14 + 8));

  const totals = emptyStats();
  for (const { table, column, stats } of summary) {
    for (const key of Object.keys(totals)) totals[key] += stats[key];
    console.log(
      `${pad(table, 18)}${pad(column, 22)}${pad(stats.scanned, 9)}${pad(stats.empty, 7)}` +
      `${pad(stats.alreadyEncrypted, 9)}` +
      `${pad(options.apply ? stats.encrypted : stats.pending, 12)}` +
      `${pad(stats.reencrypted, 14)}${pad(stats.failed, 8)}`,
    );
  }
  console.log("-".repeat(18 + 22 + 9 + 7 + 9 + 12 + 14 + 8));
  console.log(
    `${pad("TOTAL", 40)}${pad(totals.scanned, 9)}${pad(totals.empty, 7)}` +
    `${pad(totals.alreadyEncrypted, 9)}` +
    `${pad(options.apply ? totals.encrypted : totals.pending, 12)}` +
    `${pad(totals.reencrypted, 14)}${pad(totals.failed, 8)}`,
  );
  return totals;
}

// ── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    usage();
    return 0;
  }

  const envLoaded = loadEnvFile(options.envFile);
  if (!envLoaded) {
    console.log(`[backfill] no env file at ${options.envFile} (using process environment)`);
  }

  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

  if (!projectUrl.trim()) fatal("NEXT_PUBLIC_SUPABASE_URL is required.");
  if (!serviceRoleKey.trim()) fatal("SUPABASE_SERVICE_ROLE_KEY is required (server-only key; never commit it).");
  if (!process.env.PAYROLL_ENCRYPTION_KEY?.trim()) {
    fatal(
      "PAYROLL_ENCRYPTION_KEY is required. Refusing to run without a key — that would leave data in plaintext.\n" +
      "Generate one with: openssl rand -base64 32",
    );
  }

  let keyDescription;
  try {
    keyDescription = describeEncryption();
  } catch (error) {
    fatal(`Invalid encryption key configuration: ${error instanceof FieldEncryptionError ? error.message : String(error)}`);
  }
  if (!keyDescription.configured) {
    fatal(`PAYROLL_ENCRYPTION_KEY is not usable (${keyDescription.errorCode ?? "unknown error"}).`);
  }

  const selected = options.only
    ? TARGETS.filter((target) => options.only.includes(target.table))
    : TARGETS;

  if (selected.length === 0) {
    fatal(`--only did not match any table. Valid tables: ${TARGETS.map((t) => t.table).join(", ")}`);
  }

  console.log("");
  console.log("Sky Payroll — field encryption backfill");
  console.log(`Mode:              ${options.apply ? "APPLY (writing)" : "DRY RUN (no writes)"}`);
  console.log(`Rotation:          ${options.reencrypt ? "re-encrypt existing ciphertext" : "encrypt plaintext only"}`);
  console.log(`Supabase:          ${projectUrl.replace(/\/+$/, "")}`);
  console.log(`Key fingerprint:   ${keyDescription.fingerprint} (${keyDescription.previousKeyCount} previous key(s) accepted)`);
  console.log(`Tables:            ${selected.map((t) => t.table).join(", ")}`);
  console.log(`Batch size:        ${options.batch}`);

  const rest = createRestClient(projectUrl, serviceRoleKey);
  /** @type {Array<{table: string, column: string, stats: ReturnType<typeof emptyStats>}>} */
  const summary = selected.flatMap((target) =>
    target.columns.map((column) => ({ table: target.table, column, stats: emptyStats() })),
  );
  const statsFor = (table, column) => summary.find((row) => row.table === table && row.column === column).stats;

  let failedRows = 0;
  let skippedTables = 0;

  for (const target of selected) {
    const { table, idColumn, columns } = target;
    console.log(`\n[${table}] scanning…`);

    let offset = 0;
    let rowsSeen = 0;

    while (true) {
      let rows;
      try {
        rows = await rest.selectPage(table, idColumn, columns, options.batch, offset);
      } catch (error) {
        if (error instanceof HttpError && error.status === 404) {
          console.warn(`[${table}] table not found — skipped (has the migration been applied?)`);
          skippedTables += 1;
          break;
        }
        throw error;
      }

      if (!Array.isArray(rows) || rows.length === 0) break;

      for (const row of rows) {
        rowsSeen += 1;
        /** @type {Record<string, string>} */
        const updates = {};
        /** @type {Array<{column: string, kind: "encrypted" | "reencrypted"}>} */
        const pending = [];

        for (const column of columns) {
          const value = row[column];
          const stats = statsFor(table, column);
          stats.scanned += 1;

          if (value === null || value === undefined || value === "") {
            stats.empty += 1;
            continue;
          }

          if (typeof value !== "string") {
            stats.failed += 1;
            console.error(`[${table}.${column}] row ${row[idColumn]}: unexpected non-string value — skipped`);
            continue;
          }

          if (isEncryptedField(value)) {
            if (!options.reencrypt) {
              stats.alreadyEncrypted += 1;
              continue;
            }

            let plaintext;
            try {
              plaintext = decryptField(value);
            } catch (error) {
              stats.failed += 1;
              console.error(
                `[${table}.${column}] row ${row[idColumn]}: decrypt failed (${error instanceof FieldEncryptionError ? error.code : "UNKNOWN"}) — skipped`,
              );
              continue;
            }
            if (plaintext === null || plaintext === "") {
              stats.failed += 1;
              console.error(`[${table}.${column}] row ${row[idColumn]}: decrypted to empty — skipped`);
              continue;
            }

            const reencrypted = encryptField(plaintext);
            if (!reencrypted || !isEncryptedField(reencrypted) || decryptField(reencrypted) !== plaintext) {
              stats.failed += 1;
              console.error(`[${table}.${column}] row ${row[idColumn]}: re-encryption verification failed — skipped`);
              continue;
            }
            updates[column] = reencrypted;
            pending.push({ column, kind: "reencrypted" });
            continue;
          }

          // Plaintext (pre-backfill) value.
          let encrypted;
          try {
            encrypted = encryptField(value);
          } catch (error) {
            stats.failed += 1;
            console.error(
              `[${table}.${column}] row ${row[idColumn]}: encryption failed (${error instanceof FieldEncryptionError ? error.code : "UNKNOWN"}) — skipped`,
            );
            continue;
          }
          if (!encrypted || !isEncryptedField(encrypted) || decryptField(encrypted) !== value) {
            stats.failed += 1;
            console.error(`[${table}.${column}] row ${row[idColumn]}: encryption verification failed — skipped`);
            continue;
          }
          updates[column] = encrypted;
          pending.push({ column, kind: "encrypted" });
        }

        if (pending.length === 0) continue;

        if (!options.apply) {
          for (const { column } of pending) statsFor(table, column).pending += 1;
          continue;
        }

        try {
          await rest.patchRow(table, idColumn, row[idColumn], updates);
          for (const { column, kind } of pending) {
            if (kind === "reencrypted") statsFor(table, column).reencrypted += 1;
            else statsFor(table, column).encrypted += 1;
          }
        } catch (error) {
          failedRows += 1;
          for (const { column } of pending) statsFor(table, column).failed += 1;
          console.error(`[${table}] row ${row[idColumn]}: update failed — ${error.message}`);
        }
      }

      offset += rows.length;
      if (rows.length < options.batch) break;
    }

    console.log(`[${table}] scanned ${rowsSeen} row(s)`);
  }

  const totals = printSummary(summary, options);

  console.log("");
  if (!options.apply) {
    console.log("DRY RUN complete — nothing was written.");
    console.log("Re-run with --apply to encrypt the values above.");
  } else {
    console.log("Backfill complete.");
    if (options.reencrypt) {
      console.log(
        "Rotation done: once every row is re-encrypted and verified, remove PAYROLL_ENCRYPTION_KEY_PREVIOUS.",
      );
    }
  }
  if (skippedTables > 0) {
    console.log(`${skippedTables} table(s) skipped because they do not exist in this database.`);
  }
  if (totals.failed > 0 || failedRows > 0) {
    console.error(`FAILED: ${totals.failed} value(s) could not be encrypted. Re-run after fixing the errors above.`);
    return 1;
  }
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(`[backfill] fatal: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
