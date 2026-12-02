import { describe, expect, it } from "vitest";
import { DIVISIONS, divisionOf, inBangladeshBox } from "./divisions";

describe("divisions", () => {
  it("has the 8 divisions in his colours", () => {
    expect(Object.fromEntries(DIVISIONS.map((d) => [d.name, d.color]))).toEqual({
      Dhaka: "#e08a1e", Chattogram: "#3c9447", Rajshahi: "#1f74bb", Khulna: "#c13b7b",
      Barishal: "#2c3f8c", Sylhet: "#cf3f3a", Rangpur: "#7a4fa0", Mymensingh: "#118a83",
    });
  });
  // Each division's capital (his template's list) lies inside its own outline.
  it.each([
    ["Dhaka", 23.8103, 90.4125], ["Chattogram", 22.3569, 91.7832], ["Rajshahi", 24.3745, 88.6042], ["Khulna", 22.8456, 89.5403],
    ["Barishal", 22.701, 90.3535], ["Sylhet", 24.8949, 91.8687], ["Rangpur", 25.7439, 89.2752], ["Mymensingh", 24.7471, 90.4203],
  ] as const)("%s capital is in %s", (name, lat, lng) => {
    expect(divisionOf(lat, lng)).toBe(name);
  });
  it("his SL 1 (Trishal, Mymensingh: 24.5826, 90.3948) is in Mymensingh", () => {
    expect(divisionOf(24.5826, 90.3948)).toBe("Mymensingh");
  });
  it("a point in the bay inside the box goes to the nearest outline", () => {
    // South of Cox's Bazar, in the sea: inside the box, outside every outline.
    expect(DIVISIONS.some((d) => d.name === divisionOf(20.9, 92.0))).toBe(true);
    expect(divisionOf(20.9, 92.0)).toBe("Chattogram");
  });
  it("no pin, or a pin outside the box, has no division", () => {
    expect(divisionOf(null, 90)).toBeNull();
    expect(divisionOf(23, null)).toBeNull();
    expect(divisionOf(10, 10)).toBeNull();
    expect(inBangladeshBox(20.5, 88)).toBe(true);
    expect(inBangladeshBox(26.71, 90)).toBe(false);
  });
});
