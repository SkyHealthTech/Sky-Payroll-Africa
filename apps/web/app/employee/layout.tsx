import Link from "next/link";
import { verifySession, getCurrentOrg } from "../../lib/dal";
import { logout } from "../../lib/actions/auth";
import { createClient } from "../../lib/supabase/server";
import { AppBackground } from "../dashboard/app-bg";
import { BrandmarkLink } from "../dashboard/brandmark";
import { EmployeeDock } from "../dashboard/mobile-dock";

export default async function EmployeeLayout({ children }: { children: React.ReactNode }) {
  const session = await verifySession(); // redirects to /login if not authenticated
  const org = await getCurrentOrg();
  const supabase = await createClient();

  // Get employee name
  let employeeName = "";
  if (org) {
    const { data: emp } = await supabase
      .from("employees")
      .select("first_name, last_name")
      .eq("organization_id", org.organizationId)
      .eq("user_id", session.userId)
      .maybeSingle();
    if (emp) employeeName = `${emp.first_name} ${emp.last_name}`.trim();
  }

  return (
    <div className="app-shell">
      <AppBackground />
      <header className="app-topbar">
        <div className="app-topbar-left">
          <BrandmarkLink />
          <nav className="app-nav" style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <Link href="/employee" className="nav-link">Home</Link>
            <Link href="/employee/time" className="nav-link">Time</Link>
            <Link href="/employee/paystubs" className="nav-link">Paystubs</Link>
            <Link href="/employee/td1" className="nav-link">TD1</Link>
          </nav>
        </div>
        <div className="app-topbar-right">
          {employeeName && (
            <span className="app-org-name">
              {employeeName}
              {org && <span className="app-org-role"> · {org.organizationName}</span>}
            </span>
          )}
          <form action={logout}>
            <button type="submit" className="btn-ghost btn-sm">Log out</button>
          </form>
        </div>
      </header>
      <main className="app-content">{children}</main>
      <EmployeeDock />
    </div>
  );
}
