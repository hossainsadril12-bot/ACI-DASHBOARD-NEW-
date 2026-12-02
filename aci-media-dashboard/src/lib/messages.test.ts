import { describe, expect, it } from "vitest";
import { INVALID_INPUT } from "./messages";

describe("shared messages", () => {
  it("has the one generic message for input that can't be saved", () => {
    expect(INVALID_INPUT).toBe("Some values could not be saved. Check them and try again.");
  });
});
