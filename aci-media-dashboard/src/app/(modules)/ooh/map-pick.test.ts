import { describe, expect, it } from "vitest";
import { OUTSIDE_MAP } from "@/lib/ooh/edits";
import { pickStep, releaseAction, type Pick } from "./map-pick";

// Pick mode (Set on map / Move pin) as pure steps: what a pointer release does, and how the pick state moves.

const START: Pick = { siteId: "s1", location: "Trishal Bus Stand", error: null, saving: false };

describe("releaseAction", () => {
  it("while picking, a click places the pin, even over a pin or a division", () => {
    expect(releaseAction({ picking: true, moved: false, target: null })).toBe("place");
    expect(releaseAction({ picking: true, moved: false, target: { pin: "p2" } })).toBe("place");
    expect(releaseAction({ picking: true, moved: false, target: { division: "Dhaka" } })).toBe("place");
  });
  it("a drag only pans: it places nothing and opens nothing", () => {
    expect(releaseAction({ picking: true, moved: true, target: null })).toBeNull();
    expect(releaseAction({ picking: false, moved: true, target: { pin: "p2" } })).toBeNull();
  });
  it("outside pick mode a click opens the pin or selects the division, as before", () => {
    expect(releaseAction({ picking: false, moved: false, target: { pin: "p2" } })).toEqual({ pin: "p2" });
    expect(releaseAction({ picking: false, moved: false, target: { division: "Dhaka" } })).toEqual({ division: "Dhaka" });
    expect(releaseAction({ picking: false, moved: false, target: null })).toBeNull();
  });
});

describe("pickStep", () => {
  it("starts for a site with no error", () => {
    expect(pickStep(null, { type: "start", siteId: "s1", location: "Trishal Bus Stand" })).toEqual(START);
  });
  it("Cancel and Esc leave pick mode", () => {
    expect(pickStep(START, { type: "cancel" })).toBeNull();
  });
  it("a point outside Bangladesh shows the message and stays in pick mode", () => {
    expect(pickStep(START, { type: "place", lat: 27.5, lng: 90 })).toEqual({ ...START, error: OUTSIDE_MAP });
    expect(pickStep(START, { type: "place", lat: 23.8, lng: 93.1 })).toEqual({ ...START, error: OUTSIDE_MAP });
  });
  it("the box edges (20.5, 26.7, 88, 92.8) are inside", () => {
    for (const [lat, lng] of [[20.5, 88], [26.7, 92.8]]) expect(pickStep(START, { type: "place", lat, lng })).toEqual({ ...START, saving: true });
  });
  it("a point inside starts the save and clears an earlier message", () => {
    expect(pickStep({ ...START, error: OUTSIDE_MAP }, { type: "place", lat: 24.5826, lng: 90.3948 })).toEqual({ ...START, saving: true });
  });
  it("while saving, clicks, Cancel and Esc are ignored", () => {
    const saving = { ...START, saving: true };
    expect(pickStep(saving, { type: "place", lat: 24, lng: 90 })).toBe(saving);
    expect(pickStep(saving, { type: "cancel" })).toBe(saving);
  });
  it("a refused save shows its message and stays in pick mode; a saved one ends it", () => {
    const saving = { ...START, saving: true };
    expect(pickStep(saving, { type: "failed", error: "This data changed." })).toEqual({ ...START, error: "This data changed." });
    expect(pickStep(saving, { type: "saved" })).toBeNull();
  });
  it("Reload after a refusal clears the message and keeps picking", () => {
    expect(pickStep({ ...START, error: "This data changed." }, { type: "dismiss" })).toEqual(START);
  });
  it("does nothing when not picking", () => {
    expect(pickStep(null, { type: "place", lat: 24, lng: 90 })).toBeNull();
    expect(pickStep(null, { type: "cancel" })).toBeNull();
  });
});
