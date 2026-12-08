import { loginWithGoogle } from "../lib/actions/auth";

/**
 * Google's OAuth URL only exists once Austin enables the Google provider
 * in Supabase's Auth settings (a dashboard setting, not code) -- until
 * then this button still renders and still submits, it just comes back
 * with Supabase's own "provider not enabled" error via ?oauthError=1.
 *
 * Pass `next` to carry a post-auth redirect through the OAuth flow
 * (e.g. next="/join?token=abc123" on the employee invite page).
 */
export function GoogleButton({ next }: { next?: string }) {
  return (
    <form action={loginWithGoogle}>
      {next && <input type="hidden" name="next" value={next} />}
      <button type="submit" className="btn-google">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
          <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
          <path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z" />
          <path fill="#EA4335" d="M9 3.58c1.32 0 2.51.46 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
        </svg>
        Continue with Google
      </button>
    </form>
  );
}
