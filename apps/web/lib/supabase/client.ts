import { createBrowserClient } from "@supabase/ssr";

/**
 * A Supabase client for use in Client Components. Same anon key and same
 * RLS rules as the server client — the browser is never trusted with
 * anything the database itself doesn't also enforce.
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
