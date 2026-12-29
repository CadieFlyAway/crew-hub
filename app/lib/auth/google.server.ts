/**
 * Google sign-in (OpenID Connect, authorization code flow with PKCE).
 * Written against Google's documented endpoints so no third-party library
 * sits in the login path.
 */

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export interface GoogleClaims {
  iss: string;
  aud: string;
  exp: number;
  email: string;
  email_verified: boolean;
  hd?: string;
  name?: string;
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function pkceChallenge(verifier: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(digest));
}

export function authorizationUrl(o: {
  clientId: string;
  redirectUri: string;
  state: string;
  challenge: string;
  domain: string;
}) {
  const u = new URL(AUTH_URL);
  u.search = new URLSearchParams({
    client_id: o.clientId,
    redirect_uri: o.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: o.state,
    code_challenge: o.challenge,
    code_challenge_method: "S256",
    // Shows only college accounts in Google's picker. The callback still checks.
    hd: o.domain,
    prompt: "select_account",
  }).toString();
  return u.toString();
}

/** Reads the ID token's payload. Safe here because it comes straight from Google's token endpoint over TLS. */
export function decodeIdToken(idToken: string): GoogleClaims {
  const part = idToken.split(".")[1];
  if (!part) throw new Error("Malformed ID token");
  const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(json, (c) => c.charCodeAt(0))));
}

/** Accepts only a verified address on the college domain, issued for this app. */
export function checkClaims(
  c: GoogleClaims,
  o: { clientId: string; domain: string; nowSec: number },
): string | null {
  if (c.iss !== "https://accounts.google.com" && c.iss !== "accounts.google.com") return "issuer";
  if (c.aud !== o.clientId) return "audience";
  if (c.exp < o.nowSec) return "expired";
  if (!c.email_verified) return "unverified";
  const domain = o.domain.toLowerCase();
  if ((c.hd ?? "").toLowerCase() !== domain) return "domain";
  if (!c.email.toLowerCase().endsWith("@" + domain)) return "domain";
  return null;
}

export async function exchangeCode(o: {
  code: string;
  verifier: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<GoogleClaims> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: o.code,
      client_id: o.clientId,
      client_secret: o.clientSecret,
      redirect_uri: o.redirectUri,
      grant_type: "authorization_code",
      code_verifier: o.verifier,
    }),
  });
  if (!res.ok) throw new Error(`Google token exchange failed: ${res.status}`);
  const body = (await res.json()) as { id_token?: string };
  if (!body.id_token) throw new Error("Google returned no ID token");
  return decodeIdToken(body.id_token);
}
