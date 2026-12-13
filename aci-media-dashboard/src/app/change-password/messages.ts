import { WRONG_CURRENT_PASSWORD } from "@/store/staff";

// Kept out of actions.ts: a "use server" file may only export async functions.
/** For the admin, whose password is set on the server. Visitors get NOT_ADMIN_MESSAGE, as every other action. */
export const NOT_STAFF_MESSAGE = "Only people with a staff ID set their password here.";
export const MISMATCH_MESSAGE = "The two new passwords are not the same.";
export const WRONG_CURRENT_MESSAGE = WRONG_CURRENT_PASSWORD;

/** HH:MM in Dhaka, as Sign in's locked message shows it. */
export const dhakaClock = (at: Date): string =>
  at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dhaka" });

/** This screen's lock: the person is already signed in, so it does not say "Sign-in is locked". */
export const changeLockedMessage = (retryAt: Date): string => `Too many wrong tries. Try again after ${dhakaClock(retryAt)} (Dhaka time).`;
