// The 2.3 texts the client components share with the page builder. A module of its own, so the client components
// import these without pulling the builder (and its readers) into the browser bundle.

/** What a figure shows when it is empty. */
export const DASH = "–";
/** The per-month text of a site with a cost but no valid dates. */
export const NO_DATES = "no dates";

/** The page title (the h1 adds the "2.3 " number) and its help line, shared with the Excel and CSV download. */
export const OOH_NAME = "OOH Media Performance";
export const OOH_SUBTITLE = "Billboard sites, map and out-of-home spend · BDT Mn";
