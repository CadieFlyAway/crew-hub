/** What electron/preload.cjs offers the page. */
import type { CrewSnapshot } from "../../app/lib/desk";
import type { Private } from "./private";
import type { Desk } from "./state";
import type { Snapshot } from "./sync";

export type VaultState = "none" | "locked" | "open" | "damaged";
export interface SyncStatus { on: boolean; me: string | null; folder: string | null; problem: string | null; at: number | null; computers: { id: string; name: string; at: number }[] }
type No = { ok: false; problem: string };

export interface Hub {
  url: string | null;
  state: "off" | "waiting" | "on";
  code: string | null;
  crew: CrewSnapshot | null;
  at: number | null;
  problem: string | null;
}

declare global {
  interface Window {
    desk: {
      load(): Promise<Partial<Desk> | null>;
      save(d: Desk): Promise<void>;
      shortcut(): Promise<string | null>;
      hub(): Promise<Hub>;
      refresh(): Promise<Hub>;
      connect(url: string): Promise<Hub>;
      disconnect(): Promise<Hub>;
      open(to: string): Promise<void>;
      /** Money, health and the journal, encrypted. The key stays out of the page. */
      vault: {
        start(): Promise<VaultState>;
        create(passcode: string, data: Private): Promise<{ ok: true; code: string } | No>;
        unlock(secret: string, kind: "passcode" | "code"): Promise<{ ok: true; data: Partial<Private> } | No>;
        save(data: Private): Promise<void>;
        lock(): Promise<void>;
        passcode(current: string, next: string): Promise<{ ok: true } | No>;
        code(current: string): Promise<{ ok: true; code: string } | No>;
        copy(): Promise<void>;
        reset(): Promise<VaultState>;
        active(): void;
        onLocked(f: () => void): void;
      };
      /** The encrypted copy in your cloud folder. */
      sync: {
        status(): Promise<SyncStatus>;
        pick(): Promise<{ folder: string; found: "empty" | "mine" | "others" | "unreadable" } | null>;
        start(): Promise<{ ok: true; me: string } | No>;
        join(code: string, passcode: string, data: Private): Promise<{ ok: true; me: string } | No>;
        /** Null if it couldn't be read. `ready` is false if this app is too old to write safely. */
        read(): Promise<{ desk: Snapshot[]; private: Snapshot[]; ready: boolean; resend: boolean } | null>;
        write(data: { desk: Snapshot; private: Snapshot | null }): Promise<boolean>;
        off(): Promise<SyncStatus>;
        onChanged(f: () => void): void;
      };
      /** Calendars that update from the web. The links themselves stay out of the page once added. */
      links: {
        try(url: string): Promise<{ ok: true; id: string; text: string } | No>;
        keep(id: string): Promise<boolean>;
        get(id: string): Promise<{ ok: true; text: string } | No | null>;
        remove(id: string): Promise<void>;
      };
      onHub(f: (h: Hub) => void): void;
      onDump(f: () => void): void;
    };
  }
}
