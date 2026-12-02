// Messages shared by more than one save. A leaf module, so both src/lib and src/server can import it.

/** Shown for input that fails a check with no message of its own, so no schema detail reaches the screen. */
export const INVALID_INPUT = "Some values could not be saved. Check them and try again.";
