"use client";

import { useActionState, useState, useEffect, useRef } from "react";
import {
  updateRemitterType,
  updatePayFrequency,
  updateBusinessName,
  updateEftSettings,
  updateCraPayrollAccount,
  updateGeoFence,
  updateSkyWireSettings,
  type RemitterTypeFormState,
  type OrgFormState,
  type EftFormState,
  type GeoFenceFormState,
  type SkyWireFormState,
} from "../../../lib/actions/organization";
import { REMITTER_TYPES } from "../../../lib/remitter-types";

const PAY_FREQUENCIES = [
  { value: "weekly",      label: "Weekly",       helper: "52 pay periods per year." },
  { value: "biweekly",    label: "Bi-weekly",    helper: "26 pay periods per year — the most common schedule in Canada." },
  { value: "semimonthly", label: "Semi-monthly", helper: "24 pay periods per year (1st and 15th, or similar)." },
  { value: "monthly",     label: "Monthly",      helper: "12 pay periods per year." },
];

export function RemitterTypeForm({ current }: { current: string }) {
  const [state, formAction, pending] = useActionState(updateRemitterType, {} as RemitterTypeFormState);
  const helper = REMITTER_TYPES.find((t) => t.value === current)?.helper;

  return (
    <form action={formAction} className="auth-form">
      <label htmlFor="remitter_type">CRA remitter type</label>
      <select id="remitter_type" name="remitter_type" defaultValue={current}>
        {REMITTER_TYPES.map((t) => (
          <option key={t.value} value={t.value}>{t.label}</option>
        ))}
      </select>
      {helper && <p className="auth-hint">{helper}</p>}
      {state?.error && <p className="auth-error">{state.error}</p>}
      <div style={{ marginTop: 16 }}>
        <button type="submit" disabled={pending} className="btn-primary"
          style={{ width: "auto", paddingLeft: 24, paddingRight: 24 }}>
          {pending ? "Saving…" : "Save remitter type"}
        </button>
      </div>
    </form>
  );
}

export function PayFrequencyForm({ current }: { current: string }) {
  const [state, formAction, pending] = useActionState(updatePayFrequency, {} as RemitterTypeFormState);
  const helper = PAY_FREQUENCIES.find((f) => f.value === current)?.helper;

  return (
    <form action={formAction} className="auth-form">
      <label htmlFor="pay_frequency">Pay frequency</label>
      <select id="pay_frequency" name="pay_frequency" defaultValue={current}>
        {PAY_FREQUENCIES.map((f) => (
          <option key={f.value} value={f.value}>{f.label}</option>
        ))}
      </select>
      {helper && <p className="auth-hint">{helper}</p>}
      <p className="auth-hint" style={{ marginTop: 6 }}>
        Changing this affects pay period suggestions on future pay runs — past runs are unaffected.
      </p>
      {state?.error && <p className="auth-error">{state.error}</p>}
      <div style={{ marginTop: 16 }}>
        <button type="submit" disabled={pending} className="btn-primary"
          style={{ width: "auto", paddingLeft: 24, paddingRight: 24 }}>
          {pending ? "Saving…" : "Save frequency"}
        </button>
      </div>
    </form>
  );
}

export interface EftDefaults {
  eft_institution: string | null;
  eft_transit: string | null;
  eft_account: string | null;
  eft_short_name: string | null;
}

export function EftSettingsForm({ current }: { current: EftDefaults }) {
  const [state, formAction, pending] = useActionState(updateEftSettings, {} as EftFormState);
  const monoStyle = { fontFamily: "var(--font-mono)" };

  return (
    <form action={formAction} className="auth-form">
      <p style={{ fontSize: "0.88rem", color: "var(--ink-soft)", marginBottom: 20, lineHeight: 1.55 }}>
        These are <strong>your business&apos;s</strong> bank details — the account payroll is sent <em>from</em>.
        Find them on a void cheque or in your business online banking under &ldquo;direct deposit details.&rdquo;
        They appear in the header of every EFT file you download.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
        <div className="field">
          <label htmlFor="eft_institution">Institution # <span style={{ fontWeight: 400, color: "var(--ink-faint)" }}>(3 digits)</span></label>
          <input id="eft_institution" name="eft_institution" maxLength={3} placeholder="e.g. 001" defaultValue={current.eft_institution ?? ""} style={monoStyle} />
        </div>
        <div className="field">
          <label htmlFor="eft_transit">Transit # <span style={{ fontWeight: 400, color: "var(--ink-faint)" }}>(5 digits)</span></label>
          <input id="eft_transit" name="eft_transit" maxLength={5} placeholder="e.g. 00152" defaultValue={current.eft_transit ?? ""} style={monoStyle} />
        </div>
        <div className="field">
          <label htmlFor="eft_account">Account # <span style={{ fontWeight: 400, color: "var(--ink-faint)" }}>(up to 12 digits)</span></label>
          <input id="eft_account" name="eft_account" maxLength={12} placeholder="e.g. 1234567" defaultValue={current.eft_account ?? ""} style={monoStyle} />
        </div>
        <div className="field">
          <label htmlFor="eft_short_name">
            EFT sender name <span style={{ fontWeight: 400, color: "var(--ink-faint)" }}>(max 15 chars)</span>
          </label>
          <input id="eft_short_name" name="eft_short_name" maxLength={15} placeholder="e.g. EYE CENTRAL" defaultValue={current.eft_short_name ?? ""} />
          <p className="auth-hint" style={{ marginTop: 4 }}>Appears on employees&apos; bank statements.</p>
        </div>
      </div>
      {state?.error && <p className="auth-error">{state.error}</p>}
      {state?.success && <p style={{ color: "var(--success)", fontSize: "0.88rem", marginTop: 4 }}>✓ EFT settings saved.</p>}
      <button type="submit" disabled={pending} className="btn-primary" style={{ width: "auto", paddingLeft: 24, paddingRight: 24 }}>
        {pending ? "Saving…" : "Save EFT settings"}
      </button>
    </form>
  );
}

export function CraAccountForm({ current }: { current: string | null }) {
  const [state, formAction, pending] = useActionState(updateCraPayrollAccount, {} as OrgFormState);

  return (
    <form action={formAction} className="auth-form">
      <label htmlFor="cra_payroll_account">CRA payroll program account number</label>
      <input
        id="cra_payroll_account"
        name="cra_payroll_account"
        type="text"
        maxLength={20}
        placeholder="e.g. 123456789 RP0001"
        defaultValue={current ?? ""}
        style={{ fontFamily: "var(--font-mono)" }}
      />
      <p className="auth-hint">
        9-digit Business Number + RP + 4 digits. Find it on your PD7A statement or in CRA My Business Account.
        This appears on remittance summaries and is what you enter when paying CRA through your bank or
        CRA My Business Account.
      </p>
      {state?.error && <p className="auth-error">{state.error}</p>}
      {state?.success && <p style={{ color: "var(--success)", fontSize: "0.88rem" }}>✓ CRA account saved.</p>}
      <div style={{ marginTop: 16 }}>
        <button type="submit" disabled={pending} className="btn-primary"
          style={{ width: "auto", paddingLeft: 24, paddingRight: 24 }}>
          {pending ? "Saving…" : "Save CRA account"}
        </button>
      </div>
    </form>
  );
}

export function BusinessNameForm({ current }: { current: string }) {
  const [state, formAction, pending] = useActionState(updateBusinessName, {} as OrgFormState);

  return (
    <form action={formAction} className="auth-form">
      <label htmlFor="name">Business name</label>
      <input
        id="name"
        name="name"
        type="text"
        defaultValue={current}
        placeholder="Acme Optometry Inc."
        required
      />
      {state?.error && <p className="auth-error">{state.error}</p>}
      {state?.success && (
        <p style={{ color: "var(--success)", fontSize: "0.88rem", marginTop: 8 }}>
          ✓ Business name updated.
        </p>
      )}
      <div style={{ marginTop: 16 }}>
        <button type="submit" disabled={pending} className="btn-primary"
          style={{ width: "auto", paddingLeft: 24, paddingRight: 24 }}>
          {pending ? "Saving…" : "Save name"}
        </button>
      </div>
    </form>
  );
}

export interface GeoFenceDefaults {
  geo_fence_enabled:  boolean;
  geo_fence_lat:      number | null;
  geo_fence_lng:      number | null;
  geo_fence_radius_m: number;
}

export function GeoFenceForm({ current }: { current: GeoFenceDefaults }) {
  const [state, formAction, pending] = useActionState(updateGeoFence, {} as GeoFenceFormState);
  const [enabled, setEnabled] = useState(current.geo_fence_enabled);
  const [address, setAddress] = useState("");
  const [lat, setLat] = useState(current.geo_fence_lat?.toFixed(6) ?? "");
  const [lng, setLng] = useState(current.geo_fence_lng?.toFixed(6) ?? "");
  const [geocoding, setGeocoding] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoMsg, setGeoMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // On mount, reverse-geocode existing lat/lng to show a readable address
  useEffect(() => {
    const initLat = current.geo_fence_lat;
    const initLng = current.geo_fence_lng;
    if (!initLat || !initLng) return;
    fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${initLat}&lon=${initLng}&format=json`,
      { headers: { "Accept-Language": "en" } }
    )
      .then((r) => r.json())
      .then((data) => { if (data?.display_name) setAddress(data.display_name); })
      .catch(() => {/* silent — address field stays empty */});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function geocodeAddress() {
    const q = address.trim();
    if (!q) return;
    setGeocoding(true);
    setGeoMsg(null);
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1`,
        { headers: { "Accept-Language": "en" } }
      );
      const results = await r.json();
      if (!results.length) {
        setGeoMsg({ type: "err", text: "Address not found. Try a more specific address." });
        return;
      }
      const { lat: resLat, lon: resLng, display_name } = results[0];
      setLat(parseFloat(resLat).toFixed(6));
      setLng(parseFloat(resLng).toFixed(6));
      setAddress(display_name);
      setGeoMsg({ type: "ok", text: `Located: ${parseFloat(resLat).toFixed(5)}, ${parseFloat(resLng).toFixed(5)}` });
    } catch {
      setGeoMsg({ type: "err", text: "Geocoding failed — check your connection and try again." });
    } finally {
      setGeocoding(false);
    }
  }

  function captureLocation() {
    if (!navigator.geolocation) {
      setGeoMsg({ type: "err", text: "Geolocation is not supported by your browser." });
      return;
    }
    setLocating(true);
    setGeoMsg(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lt = pos.coords.latitude.toFixed(6);
        const ln = pos.coords.longitude.toFixed(6);
        setLat(lt);
        setLng(ln);
        try {
          const r = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${lt}&lon=${ln}&format=json`,
            { headers: { "Accept-Language": "en" } }
          );
          const data = await r.json();
          if (data?.display_name) setAddress(data.display_name);
        } catch { /* address field keeps previous value */ }
        setGeoMsg({ type: "ok", text: `Location set: ${parseFloat(lt).toFixed(5)}, ${parseFloat(ln).toFixed(5)}` });
        setLocating(false);
      },
      (err) => {
        setGeoMsg({ type: "err", text: `Could not get location: ${err.message}` });
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  const hasCoords = lat && lng;

  return (
    <form action={formAction} className="auth-form">
      <p style={{ fontSize: "0.88rem", color: "var(--ink-soft)", marginBottom: 20, lineHeight: 1.55 }}>
        When enabled, employees must be within the configured radius of your clinic to clock in or out.
        Their device will be asked for location permission the first time they try.
      </p>

      {/* Enable/disable toggle */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
        <button
          type="button"
          onClick={() => setEnabled((v) => !v)}
          style={{
            width: 46, height: 26, borderRadius: 13,
            background: enabled ? "var(--brand)" : "var(--line-strong)",
            border: "none", cursor: "pointer", position: "relative", flexShrink: 0,
            transition: "background 0.2s",
          }}
          aria-pressed={enabled}
        >
          <span style={{
            position: "absolute", top: 3,
            left: enabled ? 22 : 3,
            width: 20, height: 20,
            background: "#fff", borderRadius: "50%",
            transition: "left 0.2s",
            boxShadow: "0 1px 3px rgba(0,0,0,.3)",
          }} />
        </button>
        {/* Hidden fields — populated by geocoding / current location */}
        <input type="hidden" name="geo_fence_enabled" value={enabled ? "1" : "0"} />
        <input type="hidden" name="geo_fence_lat"     value={lat} />
        <input type="hidden" name="geo_fence_lng"     value={lng} />
        <span style={{ fontWeight: 600, fontSize: "0.92rem" }}>
          {enabled ? "Geofence enabled" : "Geofence disabled"}
        </span>
      </div>

      {/* Address + geocoding */}
      <div style={{ opacity: enabled ? 1 : 0.4, pointerEvents: enabled ? "auto" : "none", transition: "opacity 0.2s" }}>
        <div className="field" style={{ marginBottom: 10 }}>
          <label htmlFor="geo_address">Clinic address</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              id="geo_address"
              type="text"
              placeholder="e.g. 123 Main St, Vancouver, BC"
              value={address}
              onChange={(e) => { setAddress(e.target.value); setGeoMsg(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); geocodeAddress(); } }}
              style={{ flex: 1 }}
            />
            <button
              type="button"
              onClick={geocodeAddress}
              disabled={geocoding || !address.trim()}
              className="btn"
              style={{ flexShrink: 0, fontSize: "0.85rem", whiteSpace: "nowrap" }}
            >
              {geocoding ? "Looking up…" : "Look up"}
            </button>
          </div>
          <p className="auth-hint" style={{ marginTop: 4 }}>
            Enter your clinic&apos;s address and click &ldquo;Look up&rdquo; to set the geofence centre.
          </p>
        </div>

        <div style={{ marginBottom: 14 }}>
          <button
            type="button" onClick={captureLocation} disabled={locating}
            className="btn"
            style={{ fontSize: "0.85rem" }}
          >
            {locating ? "Detecting…" : "📍 Use my current location"}
          </button>
        </div>

        {geoMsg && (
          <p style={{
            fontSize: "0.82rem", marginBottom: 14,
            color: geoMsg.type === "ok" ? "var(--success)" : "var(--critical)",
          }}>
            {geoMsg.type === "ok" ? "✓ " : "⚠ "}{geoMsg.text}
          </p>
        )}

        {hasCoords && !geoMsg && (
          <p className="auth-hint" style={{ marginBottom: 14 }}>
            Coordinates on file: {parseFloat(lat).toFixed(5)}, {parseFloat(lng).toFixed(5)}
          </p>
        )}

        <div className="field" style={{ maxWidth: 220 }}>
          <label htmlFor="geo_radius">Allowed radius (metres)</label>
          <input
            id="geo_radius" name="geo_fence_radius_m"
            type="number" min={50} max={5000} step={50}
            defaultValue={current.geo_fence_radius_m}
          />
          <p className="auth-hint" style={{ marginTop: 4 }}>
            50 – 5000 m. 200 m is a good default for a single-location clinic.
          </p>
        </div>
      </div>

      {state?.error && <p className="auth-error">{state.error}</p>}
      {state?.success && <p style={{ color: "var(--success)", fontSize: "0.88rem" }}>✓ Geofence settings saved.</p>}

      <div style={{ marginTop: 20 }}>
        <button
          type="submit"
          disabled={pending || (enabled && !hasCoords)}
          className="btn-primary"
          style={{ width: "auto", paddingLeft: 24, paddingRight: 24 }}
        >
          {pending ? "Saving…" : "Save geofence settings"}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// SkyWireForm — connect this org to Sky Wire for payroll disbursements
// ---------------------------------------------------------------------------

export function SkyWireForm({
  currentKey,
  currentEndpoint,
}: {
  currentKey: string;
  currentEndpoint: string;
}) {
  const [state, formAction, pending] = useActionState(
    updateSkyWireSettings,
    {} as SkyWireFormState,
  );

  const maskedKey = currentKey
    ? currentKey.slice(0, 16) + "••••••••••••••••"
    : "";

  return (
    <form action={formAction} className="auth-form">
      <div className="field">
        <label htmlFor="sw_api_key">Sky Wire API key</label>
        <input
          id="sw_api_key"
          name="skywire_api_key"
          type="password"
          autoComplete="off"
          placeholder={maskedKey || "sw_live_…"}
        />
        <p className="auth-hint">
          Leave blank to keep the existing key. Generate one at{" "}
          <a href="https://wire.skyhealthtech.ca/settings" target="_blank" rel="noreferrer">
            wire.skyhealthtech.ca → Settings → API Keys
          </a>.
        </p>
      </div>

      <div className="field" style={{ maxWidth: 420 }}>
        <label htmlFor="sw_endpoint">Sky Wire endpoint</label>
        <input
          id="sw_endpoint"
          name="skywire_endpoint"
          type="text"
          defaultValue={currentEndpoint}
          placeholder="https://wire.skyhealthtech.ca"
        />
        <p className="auth-hint">
          Leave as-is unless you are running a staging instance.
        </p>
      </div>

      {state?.error && <p className="auth-error">{state.error}</p>}
      {state?.success && (
        <p style={{ color: "var(--success)", fontSize: "0.88rem" }}>
          ✓ Sky Wire settings saved.
        </p>
      )}

      <div style={{ marginTop: 20 }}>
        <button
          type="submit"
          disabled={pending}
          className="btn-primary"
          style={{ width: "auto", paddingLeft: 24, paddingRight: 24 }}
        >
          {pending ? "Saving…" : "Save Sky Wire settings"}
        </button>
      </div>
    </form>
  );
}
