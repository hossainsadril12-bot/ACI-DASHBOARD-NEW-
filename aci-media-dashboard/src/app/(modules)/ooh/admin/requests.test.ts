import { afterEach, describe, expect, it, vi } from "vitest";
import { TRY_AGAIN } from "@/lib/messages";
import { postForm, safeAction } from "./requests";

// A write that throws (network down, server action rejected) must come back as a plain refusal, so the dialog
// unlocks and says so instead of staying busy.

describe("safeAction", () => {
  it("passes the action's own result through", async () => {
    expect(await safeAction(() => Promise.resolve({ error: null, ok: true, versionId: 7 }))).toEqual({ error: null, ok: true, versionId: 7 });
    expect(await safeAction(() => Promise.resolve({ error: "Location is required." }))).toEqual({ error: "Location is required." });
  });
  it("turns a rejected action into the generic message", async () => {
    expect(await safeAction(() => Promise.reject(new Error("fetch failed")))).toEqual({ error: TRY_AGAIN });
  });
});

describe("postForm", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("passes a route's refusal through as given", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "That photo is too large (max 20 MB)." }), { status: 413 })));
    expect(await postForm("/api/ooh/photos", new FormData())).toEqual({ error: "That photo is too large (max 20 MB)." });
  });
  it("turns a network failure or an unreadable answer into the generic message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await postForm("/x", new FormData())).toEqual({ error: TRY_AGAIN });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 500 })));
    expect(await postForm("/x", new FormData())).toEqual({ error: TRY_AGAIN });
  });
});
