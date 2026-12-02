import { describe, expect, it } from "vitest";
import { STALE_MESSAGE as STORE_STALE } from "@/store/datasets";
import { INVALID_INPUT, STALE_MESSAGE, TRY_AGAIN } from "./messages";

describe("shared messages", () => {
  it("has the stale-version message here, for client code, and the store refuses with the same text", () => {
    expect(STALE_MESSAGE).toBe("This data changed after you opened it. Reload to see the latest, then make your change again.");
    expect(STORE_STALE).toBe(STALE_MESSAGE);
  });
  it("has the one message for an unexpected failure", () => {
    expect(TRY_AGAIN).toBe("Something went wrong. Please try again.");
  });
  it("has the one generic message for input that can't be saved", () => {
    expect(INVALID_INPUT).toBe("Some values could not be saved. Check them and try again.");
  });
});
