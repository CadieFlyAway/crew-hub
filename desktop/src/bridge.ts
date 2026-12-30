/** What electron/preload.cjs offers the page. */
import type { CrewSnapshot } from "../../app/lib/desk";
import type { Private } from "./private";
import type { Desk } from "./state";

export type VaultState = "none" | "locked" | "open" | "damaged";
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
      onHub(f: (h: Hub) => void): void;
      onDump(f: () => void): void;
    };
  }
}
