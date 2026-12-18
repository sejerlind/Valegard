"use client";

import { useState } from "react";

type Props = {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string;
};

export function AuthorizeForm({
  clientId,
  redirectUri,
  codeChallenge,
  state,
}: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    const response = await fetch("/oauth/authorize/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        client_id: clientId,
        redirect_uri: redirectUri,
        code_challenge: codeChallenge,
        state,
      }),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.redirect) {
      setError(data?.error ?? "Could not authorise.");
      setBusy(false);
      return;
    }

    /* Hand the code back to the application that asked for it. */
    window.location.href = data.redirect;
  }

  return (
    <form onSubmit={onSubmit} className="mt-10 space-y-5">
      <div>
        <label htmlFor="email" className="admin-label">
          Email
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="admin-input"
        />
      </div>

      <div>
        <label htmlFor="password" className="admin-label">
          Password
        </label>
        <input
          id="password"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="admin-input"
        />
      </div>

      {error && (
        <p role="alert" className="admin-error">
          {error}
        </p>
      )}

      <button type="submit" disabled={busy} className="admin-button w-full">
        {busy ? "Authorising…" : "Sign in and allow"}
      </button>
    </form>
  );
}
