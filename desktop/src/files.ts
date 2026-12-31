/** Opens files the user picked: text, spreadsheets, Word, calendars, and zips of those. */
import { unzipSync } from "fflate";
import { localDate, parseTable, type Page, readDate, type Source } from "./import";

const MAX = 25 * 1024 * 1024;
const CAN = /\.(ics|ical|csv|tsv|txt|md|markdown|text|json|xlsx|docx)$/i;
export const ACCEPT = ".ics,.ical,.csv,.tsv,.txt,.md,.markdown,.json,.xlsx,.docx,.zip";

/** Older Windows files aren't UTF-8. */
export function decode(b: Uint8Array): string {
  const as = (name: string, fatal = false) => new TextDecoder(name, { fatal }).decode(b);
  if (b[0] === 0xff && b[1] === 0xfe) return as("utf-16le");
  if (b[0] === 0xfe && b[1] === 0xff) return as("utf-16be");
  try {
    return as("utf-8", true);
  } catch {
    return as("windows-1252");
  }
}

const xml = (s: string) => new DOMParser().parseFromString(s, "text/xml");
const all = (n: Document | Element, name: string) => [...n.getElementsByTagNameNS("*", name)];

function open(bytes: Uint8Array, want: (name: string) => boolean): Record<string, Uint8Array> {
  let total = 0;
  return unzipSync(bytes, {
    filter: (f) => {
      if (!want(f.name)) return false;
      if ((total += f.originalSize) > MAX * 4) throw new Error("too big");
      return true;
    },
  });
}

/** The first sheet of an Excel file, as shown minus the formatting. */
function sheet(bytes: Uint8Array): string[][] {
  const z = open(bytes, (n) => /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(n));
  const words = z["xl/sharedStrings.xml"] ? all(xml(decode(z["xl/sharedStrings.xml"])), "si").map((si) => all(si, "t").map((t) => t.textContent).join("")) : [];
  const first = Object.keys(z).filter((n) => /sheet\d+\.xml$/.test(n)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }))[0];
  if (!first) return [];
  return all(xml(decode(z[first])), "row").map((row) => {
    const cells: string[] = [];
    for (const c of all(row, "c")) {
      const letters = /^[A-Z]+/.exec(c.getAttribute("r") ?? "")?.[0];
      const at = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : cells.length;
      if (at > 200) continue;
      const v = all(c, "v")[0]?.textContent ?? "";
      const type = c.getAttribute("t");
      cells[at] = (type === "s" ? words[Number(v)] ?? "" : type === "inlineStr" ? all(c, "t").map((t) => t.textContent).join("") : v).trim();
    }
    return Array.from(cells, (x) => x ?? "");
  }).filter((r) => r.some(Boolean));
}

const word = (bytes: Uint8Array) => {
  const doc = open(bytes, (n) => n === "word/document.xml")["word/document.xml"];
  if (!doc) throw new Error("empty");
  return all(xml(decode(doc)), "p").map((p) => all(p, "*").map((n) => (n.localName === "t" ? n.textContent : n.localName === "br" ? "\n" : n.localName === "tab" ? "\t" : "")).join("")).join("\n");
};

/** Day One journals and Google Tasks. */
function json(text: string): Pick<Source, "pages" | "table"> | null {
  const j = JSON.parse(text);
  if (Array.isArray(j?.entries)) {
    const pages: Page[] = j.entries.filter((e: any) => typeof e?.text === "string" && e.text.trim()).map((e: any) => ({
      day: readDate(String(e.creationDate ?? "")), text: e.text.replace(/!\[\]\(dayone-moment:[^)]*\)/g, "").replace(/\\([.!()\-+*_#[\]])/g, "$1").trim(),
    })).filter((p: Page) => p.text);
    return { pages };
  }
  if (/^tasks#/.test(j?.kind ?? "") && Array.isArray(j.items)) {
    const rows = j.items.flatMap((l: any) => (Array.isArray(l.items) ? l.items : [])).map((t: any) => [String(t.title ?? ""), String(t.due ?? "").slice(0, 10), t.status === "completed" ? "completed" : ""]);
    return { table: [["title", "due", "status"], ...rows] };
  }
  return null;
}

function understand(name: string, modified: string, bytes: Uint8Array): Source | null {
  const base = { name: name.split(/[\\/]/).pop()!, modified };
  const kind = /\.(\w+)$/.exec(name)?.[1].toLowerCase();
  if (kind === "xlsx") return { ...base, table: sheet(bytes) };
  if (kind === "docx") return { ...base, text: word(bytes) };
  const text = decode(bytes);
  if (kind === "json") { const r = json(text); return r && { ...base, ...r }; }
  if (kind === "csv" || kind === "tsv") return { ...base, table: parseTable(text) };
  return fromText(text, base);
}

/** Pasted words, or a plain file. */
export function fromText(text: string, base: Pick<Source, "name" | "modified">): Source {
  if (/^\s*BEGIN:VCALENDAR/i.test(text)) return { ...base, ics: text };
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  // Copied from a spreadsheet.
  if (lines.length > 1 && lines.every((l) => l.includes("\t"))) return { ...base, table: parseTable(text) };
  return { ...base, text };
}

export async function readFiles(files: File[]): Promise<{ sources: Source[]; trouble: string[] }> {
  const sources: Source[] = [];
  const trouble: string[] = [];
  const take = (name: string, modified: string, bytes: Uint8Array) => {
    try {
      const s = understand(name, modified, bytes);
      if (s) sources.push(s);
      else trouble.push(`${name}: The Athenaeum doesn’t know this kind of file.`);
    } catch {
      trouble.push(`${name}: couldn’t be read. It may be damaged or locked.`);
    }
  };
  for (const f of files) {
    const modified = localDate(new Date(f.lastModified || Date.now()));
    if (f.size > MAX) trouble.push(`${f.name}: over 25 MB, which is too big.`);
    else if (/\.zip$/i.test(f.name)) {
      try {
        const inside = Object.entries(open(new Uint8Array(await f.arrayBuffer()), (n) => CAN.test(n) && !/(^|\/)(\.|__MACOSX)/.test(n)));
        if (!inside.length) trouble.push(`${f.name}: nothing inside that The Athenaeum can read.`);
        for (const [name, bytes] of inside.sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))) take(name, modified, bytes);
      } catch {
        trouble.push(`${f.name}: couldn’t be opened. It may be damaged, too big, or locked.`);
      }
    } else if (/\.xls$/i.test(f.name)) trouble.push(`${f.name}: that’s an older Excel file. Save it as .xlsx or .csv first.`);
    else if (/\.pdf$/i.test(f.name)) trouble.push(`${f.name}: PDFs can’t be read. Look for a CSV or Excel download instead.`);
    else if (!CAN.test(f.name)) trouble.push(`${f.name}: The Athenaeum doesn’t know this kind of file.`);
    else {
      try {
        take(f.name, modified, new Uint8Array(await f.arrayBuffer()));
      } catch {
        trouble.push(`${f.name}: couldn’t be read. Try picking it again.`);
      }
    }
  }
  return { sources, trouble };
}
