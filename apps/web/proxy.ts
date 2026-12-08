import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Next.js 16 renamed `middleware.ts` to `proxy.ts` — same mechanics, new name.
const PUBLIC_ROUTES = ["/login", "/signup", "/auth/callback"];

// Routes that expired/trialing-past-end users can still reach
const BILLING_ALLOWED = [
  "/dashboard/settings",
  "/dashboard/accounts",
  "/api/billing",
  "/api/referral",
];

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // Inject x-pathname so server components (layouts) can read the current path
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", path);

  let response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("x-pathname", path);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request: { headers: requestHeaders } });
          response.headers.set("x-pathname", path);
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // Refresh session cookie and check auth
  const { data } = await supabase.auth.getClaims();
  const isAuthed = !!data?.claims;

  const isPublicRoute = PUBLIC_ROUTES.includes(path);

  // API routes (including Stripe webhook) must never be redirected to /login
  if (!isAuthed && !isPublicRoute && !path.startsWith("/api/") && path !== "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (isAuthed && isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  // ── Subscription gate ─────────────────────────────────────────────────────
  // Skip API routes, webhook, and billing-allowed paths. The dashboard home
  // stays reachable while locked so the owner can see status and pick a plan.
  const isWebhook = path.startsWith("/api/billing/webhook");
  const isAllowed = path === "/dashboard" || BILLING_ALLOWED.some((p) => path.startsWith(p));

  if (isAuthed && !isWebhook && !isAllowed && (path.startsWith("/dashboard") || path.startsWith("/employee"))) {
    try {
      const userId = data?.claims?.sub;
      if (userId) {
        const { data: membership } = await supabase
          .from("memberships")
          .select("organization_id")
          .eq("user_id", userId)
          .maybeSingle();

        if (membership?.organization_id) {
          const { data: org } = await supabase
            .from("organizations")
            .select("plan_status, trial_ends_at, created_at")
            .eq("id", membership.organization_id)
            .maybeSingle();

          if (org) {
            const status = (org as any).plan_status as string | null;
            // Legacy trialing orgs may predate trial_ends_at. Treat their
            // original 5-day preview as starting at organization creation.
            const createdAt = (org as any).created_at ? new Date((org as any).created_at) : null;
            const fallbackEnd = createdAt ? new Date(createdAt.getTime() + 5 * 86_400_000) : null;
            const trialEnd = (org as any).trial_ends_at
              ? new Date((org as any).trial_ends_at)
              : fallbackEnd;

            const hasActiveTrial = status === "trialing" && !!trialEnd && trialEnd.getTime() > Date.now();
            const hasActivePlan = status === "active";
            const locked = !hasActivePlan && !hasActiveTrial;

            if (locked) {
              const url = request.nextUrl.clone();
              url.pathname = "/dashboard/settings";
              url.search = "?expired=1";
              return NextResponse.redirect(url);
            }
          }
        }
      }
    } catch {
      // Fail open — a DB blip should not lock users out
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
