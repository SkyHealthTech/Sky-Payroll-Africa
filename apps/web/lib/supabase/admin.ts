import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Supabase admin client — uses the service-role key so it bypasses RLS
 * and can manage users without email confirmation.
 *
 * ONLY use this in Server Actions or Route Handlers — never in client
 * components or anywhere the service-role key could leak to the browser.
 *
 * Requires SUPABASE_SERVICE_ROLE_KEY in your environment. If the key is
 * missing this throws, so callers should guard with
 * `if (process.env.SUPABASE_SERVICE_ROLE_KEY) { ... }`.
 */
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}
