"use client";

import { useEffect, useState } from "react";

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function firstName(email: string) {
  const prefix = (email.split("@")[0] || "there").replace(/[._-]/g, " ");
  const name = prefix.split(" ").filter(Boolean)[0] ?? "there";
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function today() {
  return new Date().toLocaleDateString("en-CA", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function Welcome({ email, firstName: first }: { email: string; firstName?: string }) {
  const [greet, setGreet] = useState("");
  const [date, setDate] = useState("");

  useEffect(() => {
    setGreet(greeting());
    setDate(today());
  }, []);

  if (!greet) return <div style={{ height: 72 }} />;

  return (
    <div className="welcome">
      <div>
        <div className="welcome-date">
          <span className="welcome-dot" />
          {date}
        </div>
        <h1 className="welcome-title">
          {greet}, <span>{first?.trim() || firstName(email)}</span>
        </h1>
        {email && (
          <div className="welcome-account" title="Signed-in account">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="m3 7 9 6 9-6" />
            </svg>
            {email}
          </div>
        )}
      </div>
    </div>
  );
}
