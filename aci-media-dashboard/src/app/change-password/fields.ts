// Shared by the form (a client file) and the page's placeholder (a server file), so it imports nothing.
export const FIELDS = [
  { name: "current", label: "Current password", autoComplete: "current-password" },
  { name: "next", label: "New password", autoComplete: "new-password" },
  { name: "repeat", label: "Repeat new password", autoComplete: "new-password" },
] as const;

/** Which fields an error is about: the current password, or the two new ones. None for a lock or the address limit. */
export type InvalidFields = "current" | "new";

export type ChangePasswordState = { error: string | null; invalid?: InvalidFields };

export const isInvalid = (state: ChangePasswordState, field: (typeof FIELDS)[number]["name"]): boolean =>
  state.invalid === "current" ? field === "current" : state.invalid === "new" && field !== "current";
