import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/**
 * A Supabase client bound to the current request's cookies, scoped to
 * whoever is logged in — RLS enforces what they can actually see or
 * change. Use this in Server Components, Server Actions, and Route
 * Handlers. Never reuse a single instance across requests.
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Called from a Server Component (not a Server Action or Route
            // Handler) — cookies can't be written here. proxy.ts is what
            // actually refreshes the session on every request, so this is
            // safe to ignore; see the Next.js cookies() docs.
          }
        },
      },
    },
  );
}
