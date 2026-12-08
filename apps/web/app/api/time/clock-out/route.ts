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
    const { entry_id, break_minutes = 0, notes, lat, lng } = await req.json();

    if (!entry_id) return NextResponse.json({ error: "entry_id required" }, { status: 400 });

    const supabase = await createClient();

    // Verify entry belongs to this org and is open
    const { data: entry } = await supabase
      .from("time_entries")
      .select("id, clocked_out_at")
      .eq("id", entry_id)
      .eq("organization_id", org.organizationId)
      .maybeSingle();

    if (!entry) return NextResponse.json({ error: "Entry not found." }, { status: 404 });
    if (entry.clocked_out_at) return NextResponse.json({ error: "Already clocked out." }, { status: 409 });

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
          error: `You are ${Math.round(dist)} m from the clinic (limit: ${radius} m). Move closer to clock out.`,
          geo_error: true,
        }, { status: 403 });
      }
    }

    const { error } = await supabase
      .from("time_entries")
      .update({
        clocked_out_at: new Date().toISOString(),
        break_minutes: Math.max(0, Number(break_minutes) || 0),
        notes: notes?.trim() || null,
      })
      .eq("id", entry_id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
