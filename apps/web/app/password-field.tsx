"use client";

import { useState } from "react";

/**
 * A password input with a show/hide toggle. Plain HTML input under the
 * hood (name/required/etc. all pass through) so it works with Server
 * Actions exactly like a normal <input type="password"> — the toggle is
 * purely a client-side display convenience.
 */
export function PasswordField({
  id,
  name,
  autoComplete,
  required,
  minLength,
}: {
  id: string;
  name: string;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="password-field">
      <input
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        required={required}
        minLength={minLength}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? "Hide" : "Show"}
      </button>
    </div>
  );
}
