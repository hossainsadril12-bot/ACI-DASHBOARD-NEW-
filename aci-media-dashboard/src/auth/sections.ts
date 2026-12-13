/** The menu groups the admin can give a person. No imports: the store schema and client code both use this. */
export const SECTION_KEYS = ["home", "campaign", "plan", "spend", "channel", "billing"] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];
