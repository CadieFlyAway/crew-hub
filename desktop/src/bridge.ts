/** What electron/preload.cjs offers the page. */
import type { CrewSnapshot } from "../../app/lib/desk";
import type { Desk } from "./state";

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
      onHub(f: (h: Hub) => void): void;
      onDump(f: () => void): void;
    };
  }
}
