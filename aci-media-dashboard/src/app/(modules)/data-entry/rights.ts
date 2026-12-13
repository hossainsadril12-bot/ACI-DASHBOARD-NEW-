import { canEnterData, type Person } from "@/auth/access";

/** What 6 Data Entry draws for this person: upload cards and manual entry for whoever may enter data (the admin, an
 *  editor), restore of old versions for the admin only. Drawing is for clarity only: every action checks again. */
export function dataEntryRights(person: Person): { enter: boolean; restore: boolean } {
  return { enter: canEnterData(person), restore: person.kind === "admin" };
}
