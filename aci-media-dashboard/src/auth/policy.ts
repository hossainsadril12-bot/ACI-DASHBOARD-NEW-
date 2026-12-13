/**
 * The old read/write check, kept for the API routes that still call it: everyone reads, only the admin writes.
 * Per-person access (staff ID, sections, businesses) lives in src/auth/access.ts: the gate, canEnterData,
 * canGetSourceFiles and businessScopeFor. New code uses those, not this.
 */
export type Viewer = { kind: "admin" } | { kind: "viewer" };
export type Action = "read" | "write";

export function can(viewer: Viewer, action: Action): boolean {
  return action === "read" ? true : viewer.kind === "admin";
}
