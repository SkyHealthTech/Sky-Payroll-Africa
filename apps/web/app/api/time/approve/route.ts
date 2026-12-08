import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireCurrentOrg } from "../../../../lib/dal";
import { createClient } from "../../../../lib/supabase/server";

export async function POST(req: NextRequest) {
  try {
    const org = await requireCurrentOrg();
    if (org.role !== "owner" && org.role !== "admin") {
      return NextResponse.json({ error: "Only owners and admins can approve time entries." }, { status: 403 });
    }

    // Support both JSON body and form submission
    let entry_id: string | null = null;
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = await req.json();
      entry_id = body.entry_id;
    } else {
      const form = await req.formData();
      entry_id = form.get("entry_id") as string;
    }

    if (!entry_id) return NextResponse.json({ error: "entry_id required" }, { status: 400 });

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { error } = await supabase
      .from("time_entries")
      .update({ approved_by: user?.id, approved_at: new Date().toISOString() })
      .eq("id", entry_id)
      .eq("organization_id", org.organizationId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    revalidatePath("/dashboard/time");
    revalidatePath("/dashboard");
    revalidatePath("/employee/time");
    revalidatePath("/employee");

    // Redirect back after form submission
    if (!contentType.includes("application/json")) {
      return NextResponse.redirect(new URL("/dashboard/time", req.url));
    }
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
