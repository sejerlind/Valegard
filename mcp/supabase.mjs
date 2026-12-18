/*
 * A small REST client for Supabase, in place of @supabase/supabase-js.
 *
 * The official library builds a realtime websocket client as soon as you
 * call createClient, and recent versions need a native WebSocket, which
 * Node only has from 22. This server never uses realtime, so talking to
 * PostgREST and GoTrue over plain fetch avoids that entirely — and keeps
 * the install to two dependencies.
 */

export class SupabaseRest {
  constructor(url, anonKey) {
    this.url = url.replace(/\/+$/, "");
    this.anonKey = anonKey;
    this.accessToken = null;
  }

  get #headers() {
    return {
      apikey: this.anonKey,
      Authorization: `Bearer ${this.accessToken ?? this.anonKey}`,
      "Content-Type": "application/json",
    };
  }

  async #parse(response) {
    const body = await response.text();
    const data = body ? JSON.parse(body) : null;

    if (!response.ok) {
      // PostgREST says `message`; GoTrue says `msg` or `error_description`.
      const message =
        data?.message ??
        data?.msg ??
        data?.error_description ??
        data?.error ??
        `${response.status} ${response.statusText}`;
      throw new Error(message);
    }
    return data;
  }

  /** Exchanges email and password for an access token. */
  async signIn(email, password) {
    const response = await fetch(
      `${this.url}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: { apikey: this.anonKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      },
    );
    const data = await this.#parse(response);
    this.accessToken = data.access_token;
    return data.user ?? null;
  }

  async rpc(name, args = {}) {
    const response = await fetch(`${this.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: this.#headers,
      body: JSON.stringify(args),
    });
    return this.#parse(response);
  }

  /** `filters` is an array of ready-made PostgREST query parts. */
  async select(table, { columns = "*", filters = [], order = [], limit } = {}) {
    const parts = [`select=${encodeURIComponent(columns)}`, ...filters];
    if (order.length) parts.push(`order=${order.join(",")}`);
    if (limit) parts.push(`limit=${limit}`);

    const response = await fetch(
      `${this.url}/rest/v1/${table}?${parts.join("&")}`,
      { headers: this.#headers },
    );
    return this.#parse(response);
  }

  async insert(table, row) {
    const response = await fetch(`${this.url}/rest/v1/${table}`, {
      method: "POST",
      headers: { ...this.#headers, Prefer: "return=representation" },
      body: JSON.stringify(row),
    });
    return this.#parse(response);
  }

  async update(table, patch, filters) {
    const response = await fetch(
      `${this.url}/rest/v1/${table}?${filters.join("&")}`,
      {
        method: "PATCH",
        headers: { ...this.#headers, Prefer: "return=representation" },
        body: JSON.stringify(patch),
      },
    );
    return this.#parse(response);
  }
}

/**
 * PostgREST reads *, ( ) and , as syntax inside filters, so a search term
 * carrying them would change the query rather than be matched by it.
 */
export function safeTerm(value) {
  return value.replace(/[*(),.:]/g, " ").trim();
}
