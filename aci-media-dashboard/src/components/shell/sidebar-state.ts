export const SIDEBAR_KEY = "aci-sidebar";

export type SidebarStored = "collapsed" | "expanded";

function defaultStorage(): Storage | null {
  return typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null;
}

export function readSidebarState(
  storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): SidebarStored {
  if (!storage) return "expanded";
  try {
    return storage.getItem(SIDEBAR_KEY) === "collapsed" ? "collapsed" : "expanded";
  } catch {
    return "expanded";
  }
}

export function writeSidebarState(
  state: SidebarStored,
  storage: Pick<Storage, "setItem"> | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(SIDEBAR_KEY, state);
  } catch {
    // Private mode or quota errors: the folded state simply is not remembered.
  }
}

export const SIDEBAR_BOOT_SCRIPT =
  'try{if(localStorage.getItem("aci-sidebar")==="collapsed")document.documentElement.setAttribute("data-sidebar-boot","collapsed")}catch(e){}';
