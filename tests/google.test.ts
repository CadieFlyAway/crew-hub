import { describe, expect, it } from "vitest";
import { checkClaims, decodeIdToken } from "../app/lib/auth/google.server";

const o = { clientId: "app-id", domain: "example.edu", nowSec: 1_000 };
const good = {
  iss: "https://accounts.google.com",
  aud: "app-id",
  exp: 2_000,
  email: "maya@example.edu",
  email_verified: true,
  hd: "example.edu",
  name: "Maya",
  sub: "1",
};

describe("checkClaims", () => {
  it("accepts a verified college account", () => expect(checkClaims(good, o)).toBeNull());
  it("refuses another issuer", () => expect(checkClaims({ ...good, iss: "https://evil.example" }, o)).toBe("issuer"));
  it("refuses a token for another app", () => expect(checkClaims({ ...good, aud: "other" }, o)).toBe("audience"));
  it("refuses an expired token", () => expect(checkClaims({ ...good, exp: 999 }, o)).toBe("expired"));
  it("refuses an unverified email", () => expect(checkClaims({ ...good, email_verified: false }, o)).toBe("unverified"));
  it("refuses personal Gmail", () =>
    expect(checkClaims({ ...good, email: "maya@gmail.com", hd: undefined }, o)).toBe("domain"));
  it("refuses a lookalike domain", () =>
    expect(checkClaims({ ...good, email: "maya@notexample.edu", hd: "notexample.edu" }, o)).toBe("domain"));
});

describe("decodeIdToken", () => {
  it("reads the payload, including non-ASCII names", () => {
    const payload = Buffer.from(JSON.stringify({ ...good, name: "José" })).toString("base64url");
    expect(decodeIdToken(`x.${payload}.y`).name).toBe("José");
  });
  it("refuses a malformed token", () => expect(() => decodeIdToken("nope")).toThrow());
});
