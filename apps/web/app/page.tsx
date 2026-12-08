import { redirect } from "next/navigation";
import { createClient } from "../lib/supabase/server";

// This is a placeholder root route for Phase 0 — the real marketing site
// (the brown/white artifact prototype) migrates here in a later piece.
// For now it just routes people to the right place.
export default async function RootPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  redirect(data?.claims ? "/dashboard" : "/login");
}
