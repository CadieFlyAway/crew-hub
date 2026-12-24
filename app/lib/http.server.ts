/** Small helpers for cookies and request checks. */

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export function cookie(
  request: Request,
  name: string,
  value: string,
  o: { maxAge: number; path?: string },
): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=${o.path ?? "/"}; Max-Age=${o.maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

/** Refuses form posts from other sites. Call at the top of every action. */
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    throw new Response("Cross-site request refused", { status: 403 });
  }
}

export const isLocalhost = (request: Request) =>
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(request.url).hostname);
