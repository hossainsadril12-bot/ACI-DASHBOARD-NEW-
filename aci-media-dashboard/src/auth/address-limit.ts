import { headers } from "next/headers";
import { clientKey, namedRateLimiter } from "@/server/rate-limit";

export const TOO_MANY_TRIES = "Too many sign-in tries. Try again in a few minutes.";

/**
 * 20 password tries per 10 minutes from one address, on top of the per-account lock, so one address cannot
 * walk through many staff IDs. `name` keeps each form's count apart. For server actions: reads the request headers.
 */
export async function addressAllowed(name: "sign-in" | "change-password"): Promise<boolean> {
  const req = new Request("http://local/", { headers: await headers() });
  return namedRateLimiter(name, { limit: 20, windowMs: 10 * 60_000 }).hit(clientKey(req)).ok;
}
