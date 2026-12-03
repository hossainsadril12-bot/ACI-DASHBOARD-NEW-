// Messages shared by more than one save. A leaf module, so both src/lib and src/server can import it.

/** Shown for input that fails a check with no message of its own, so no schema detail reaches the screen. */
export const INVALID_INPUT = "Some values could not be saved. Check them and try again.";

/** A save refused because the data changed since the page loaded (the store's version check). */
export const STALE_MESSAGE = "This data changed after you opened it. Reload to see the latest, then make your change again.";

/** Shown for an unexpected failure; the detail goes to the server log only. */
export const TRY_AGAIN = "Something went wrong. Please try again.";
