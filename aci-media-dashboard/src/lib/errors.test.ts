import { describe, expect, it } from "vitest";
import { ValidationError as ServerValidationError } from "@/server/errors";
import { ValidationError } from "./errors";

describe("ValidationError", () => {
  it("lives in a leaf module client code can import, and the server's import is the same class", () => {
    expect(ServerValidationError).toBe(ValidationError);
    const e = new ValidationError("Location is required.");
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe("ValidationError");
    expect(e.message).toBe("Location is required.");
  });
});
