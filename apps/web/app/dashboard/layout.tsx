import Link from "next/link";
import { verifySession, getCurrentOrg, getOrgs } from "../../lib/dal";
import { logout } from "../../lib/actions/auth";
import { switchOrg } from "../../lib/actions/organization";
import { NavLinks } from "./nav-links";
import { AppBackground } from "./app-bg";
import { BrandmarkLink } from "./brandmark";
import { SupportChatPanel } from "./support-chat-panel";
import { AdminDock } from "./mobile-dock";
import { createClient } from "../../lib/supabase/server";
import { TVOpenEffect } from "../../components/TVOpenEffect";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await verifySession(); // redirects to /login if not authenticated
  const supabaseForUser = await createClient();
  const { data: { user } } = await supabaseForUser.auth.getUser();
  const userEmail = user?.email ?? null;
  const initials = (userEmail ?? "SP").slice(0, 2).toUpperCase();
  const [org, allOrgs] = await Promise.all([getCurrentOrg(), getOrgs()]);

  // Subscription gate is enforced in middleware.ts before this layout renders.
  // No duplicate check needed here.
  const multiCompany = allOrgs.length > 1;

  return (
    <>
    <TVOpenEffect>
    <div className="app-shell">
      <AppBackground />
      <header className="app-topbar">
        <div className="app-topbar-left">
          <BrandmarkLink />
          <NavLinks />
        </div>
        <div className="app-topbar-right">
          {/* ── Company switcher ── */}
          {org ? (
            multiCompany ? (
              <div style={{ position: "relative" }} className="company-switcher">
                <form action={switchOrg} style={{ display: "contents" }}>
                  <select
                    name="org_id"
                    defaultValue={org.organizationId}
                    onChange={(e) => {
                      const form = e.currentTarget.closest("form") as HTMLFormElement;
                      const input = document.createElement("input");
                      input.type = "hidden";
                      input.name = "org_id";
                      input.value = e.currentTarget.value;
                      form.appendChild(input);
                      form.requestSubmit();
                    }}
                    aria-label="Switch company"
                  >
                    {allOrgs.map((o) => (
                      <option key={o.organizationId} value={o.organizationId}>
                        {o.organizationName}
                      </option>
                    ))}
                  </select>
                </form>
                <Link href="/onboarding?new=1" className="app-add-company">+ Add</Link>
              </div>
            ) : (
              <span className="app-org-name">
                {org.organizationName}
                <span className="app-org-role"> · {org.role}</span>
                <Link href="/onboarding?new=1" className="app-add-company" style={{ marginLeft: 8 }}>
                  + Add
                </Link>
              </span>
            )
          ) : (
            <Link href="/onboarding" className="app-org-name">
              Set up your business →
            </Link>
          )}

          <Link href="/dashboard/payroll" className="btn-primary btn-sm app-run-btn">
            Run payroll
          </Link>

          {/* Clock-in shortcut */}
          <Link
            href="/dashboard/time"
            className="app-settings-mobile"
            title="Clock In / Out"
            aria-label="Clock In / Out"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </Link>

          {/* Settings shortcut */}
          <Link
            href="/dashboard/settings"
            className="app-settings-mobile"
            title="Settings"
            aria-label="Settings"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </Link>

          {/* Account chip */}
          {userEmail && (
            <Link href="/dashboard/profile" title={userEmail} className="app-user-chip">
              <span className="app-avatar">{initials}</span>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{userEmail}</span>
            </Link>
          )}

          <form action={logout}>
            <button type="submit" className="btn-ghost btn-sm">Log out</button>
          </form>
        </div>
      </header>
      <main className="app-content">{children}</main>
    </div>
    </TVOpenEffect>
    {/* Fixed overlays live outside the TV animation wrapper: its filter creates
        a containing block and would otherwise pin them to the document bottom. */}
    <AdminDock />
    <SupportChatPanel />
    </>
  );
}
