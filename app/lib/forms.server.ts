/** Small helpers for reading form posts and answering them. */
import { data } from "react-router";

export const str = (f: FormData, k: string, max = 200) =>
  String(f.get(k) ?? "").trim().slice(0, max);

/** A refusal the page shows next to the form. */
export const refuse = (reason: string, status = 400) =>
  data({ ok: false as const, reason, message: undefined }, { status });

export const done = (message: string) => ({ ok: true as const, message, reason: undefined });
