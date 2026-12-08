import { NextRequest, NextResponse } from "next/server";
import { requireCurrentOrg } from "../../../../lib/dal";
import { createClient } from "../../../../lib/supabase/server";

/** Haversine distance in metres between two WGS84 coordinates. */
function haversineMetres(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function POST(req: NextRequest) {
  try {
    const org = await requireCurrentOrg();
    const { employee_id, notes, lat, lng } = await req.json();

    if (!employee_id) return NextResponse.json({ error: "employee_id required" }, { status: 400 });

    const supabase = await createClient();

    // Guard: only allow if employee belongs to this org
    const { data: emp } = await supabase
      .from("employees")
      .select("id")
      .eq("id", employee_id)
      .eq("organization_id", org.organizationId)
      .maybeSingle();
    if (!emp) return NextResponse.json({ error: "Employee not found." }, { status: 404 });

    // Guard: no open entry already exists
    const { data: open } = await supabase
      .from("time_entries")
      .select("id")
      .eq("employee_id", employee_id)
      .is("clocked_out_at", null)
      .maybeSingle();
    if (open) return NextResponse.json({ error: "Already clocked in." }, { status: 409 });

    // Geofence check
    const { data: orgRow } = await supabase
      .from("organizations")
      .select("geo_fence_enabled, geo_fence_lat, geo_fence_lng, geo_fence_radius_m")
      .eq("id", org.organizationId)
      .maybeSingle();

    if (orgRow?.geo_fence_enabled) {
      const fenceLat = orgRow.geo_fence_lat as number | null;
      const fenceLng = orgRow.geo_fence_lng as number | null;
      const radius   = (orgRow.geo_fence_radius_m as number | null) ?? 200;

      if (!fenceLat || !fenceLng) {
        return NextResponse.json({ error: "Geofence is enabled but the location has not been configured. Contact your admin." }, { status: 403 });
      }

      const clientLat = typeof lat === "number" ? lat : parseFloat(lat ?? "");
      const clientLng = typeof lng === "number" ? lng : parseFloat(lng ?? "");

      if (isNaN(clientLat) || isNaN(clientLng)) {
        return NextResponse.json({ error: "Location required — please allow location access and try again." }, { status: 403 });
      }

      const dist = haversineMetres(clientLat, clientLng, fenceLat, fenceLng);
      if (dist > radius) {
        return NextResponse.json({
          error: `You are ${Math.round(dist)} m from the clinic (limit: ${radius} m). Move closer to clock in.`,
          geo_error: true,
        }, { status: 403 });
      }
    }

    const { data, error } = await supabase
      .from("time_entries")
      .insert({
        organization_id: org.organizationId,
        employee_id,
        clocked_in_at: new Date().toISOString(),
        notes: notes?.trim() || null,
      })
      .select("id")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, entry_id: data.id });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
