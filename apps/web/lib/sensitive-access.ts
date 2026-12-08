/**
 * Who may see full SINs and bank account numbers.
 *
 * Encryption protects data at rest; this module is the second half: even an
 * authorised org member querying Supabase directly only ever receives
 * ciphertext, and the server only decrypts into a response for these roles.
 *
 * Policy (PIPEDA minimum-necessary):
 *   - owner / admin  → full SIN, institution, transit, account (edit form,
 *                      EFT file, T4/ROE PDFs).
 *   - bookkeeper     → masked SIN / account only, read-only sensitive fields.
 *   - employee       → masked values, except their own T4/ROE record, which
 *                      they have a right to receive in full.
 */

export type OrgRole = "owner" | "admin" | "bookkeeper" | "employee" | string;

/** Roles allowed to read full bank/SIN values. */
export function canViewSensitiveFields(role: OrgRole): boolean {
  return role === "owner" || role === "admin";
}

/**
 * Roles allowed to create/update sensitive values. Kept identical to the
 * read policy: a role that cannot read a field cannot accidentally overwrite
 * it with a blank/masked value.
 */
export function canManageSensitiveFields(role: OrgRole): boolean {
  return canViewSensitiveFields(role);
}

/**
 * Access to one employee's full SIN/T4/ROE: owner/admin for anyone, or the
 * employee viewing their own linked record.
 */
export function canViewEmployeeSensitive(
  role: OrgRole,
  employeeUserId: string | null | undefined,
  currentUserId: string | null | undefined,
): boolean {
  if (canViewSensitiveFields(role)) return true;
  return Boolean(employeeUserId && currentUserId && employeeUserId === currentUserId);
}
