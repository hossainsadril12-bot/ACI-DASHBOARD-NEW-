import { canEnterData, canGetSourceFiles, type Person } from "@/auth/access";

/** Why someone only reads 6 Data Entry: a visitor may sign in; a signed-in person's access is read only. */
export type DataEntryLock = "sign-in" | "read-only" | null;

export type DataEntryRights = { enter: boolean; restore: boolean; download: boolean; lock: DataEntryLock };

/** What 6 Data Entry draws for this person: upload cards and manual entry for whoever may enter data (the admin, an
 *  editor), restore of old versions for the admin only, the original files in Upload History for whoever enters data
 *  and may get source files (never a person limited to some businesses). Drawing is for clarity only: every action
 *  and the download route check again. */
export function dataEntryRights(person: Person): DataEntryRights {
  const enter = canEnterData(person);
  return {
    enter,
    restore: person.kind === "admin",
    download: enter && canGetSourceFiles(person),
    lock: enter ? null : person.kind === "visitor" ? "sign-in" : "read-only",
  };
}
