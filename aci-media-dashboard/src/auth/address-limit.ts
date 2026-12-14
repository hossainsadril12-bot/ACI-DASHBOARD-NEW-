import { headers } from "next/headers";
import { clientKey } from "@/server/rate-limit";

export const TOO_MANY_TRIES = "Too many sign-in tries. Try again in a few minutes.";

const LIMIT = 20;
const WINDOW_MS = 10 * 60_000;
const MAX_KEYS = 10_000;

type Window = { start: number; count: number };
/** Failed tries per form and address, in a fixed 10-minute window. Made on first use, so nothing runs at import. */
let windows: Map<string, Window> | undefined;

export type AddressTry = { allowed: boolean; succeeded(): void };

/**
 * 20 failed password tries per 10 minutes from one address, on top of the per-account lock, so one address cannot
 * walk through many staff IDs. Right tries are not counted, so a whole office behind one address can sign in.
 * The try counts the moment it starts (parallel guesses cannot overrun the limit) and is given back by
 * `succeeded()`. `name` keeps each form's count apart. For server actions: reads the request headers.
 */
export async function beginAddressTry(name: "sign-in" | "change-password" | "reset", now: number = Date.now()): Promise<AddressTry> {
  const key = `${name}:${clientKey(new Request("http://local/", { headers: await headers() }))}`;
  windows ??= new Map();
  let w = windows.get(key);
  if (!w || now - w.start >= WINDOW_MS) {
    if (!w) makeRoom(windows, now);
    w = { start: now, count: 0 };
    windows.set(key, w);
  }
  if (w.count >= LIMIT) return { allowed: false, succeeded: () => {} };
  w.count++;
  const counted = w;
  let given = false;
  return {
    allowed: true,
    succeeded: () => {
      if (given || windows?.get(key) !== counted) return;
      given = true;
      counted.count--;
    },
  };
}

/** Keeps the Map within MAX_KEYS: expired windows go first; if that is not enough, it starts again empty. */
function makeRoom(map: Map<string, Window>, now: number): void {
  if (map.size < MAX_KEYS) return;
  for (const [k, w] of map) if (now - w.start >= WINDOW_MS) map.delete(k);
  if (map.size >= MAX_KEYS) map.clear();
}

/** For tests: forget every count. */
export function resetAddressLimits(): void {
  windows = undefined;
}
