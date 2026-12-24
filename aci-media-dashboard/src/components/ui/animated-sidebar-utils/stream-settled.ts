// React streams Suspense boundaries into the page, reveals them in batches (even after the HTML has finished loading)
// and then hydrates them. A context change (or an unmount) above a boundary that is not settled yet goes wrong:
// - still waiting for its reveal: React client-renders it and the content streamed for it is left behind as a
//   hidden copy;
// - revealed but not hydrated yet: it hydrates with the new values, and React does not patch the server's attributes.
// The sidebar's state changes after hydration (the phone flag, the remembered fold, any toggle) therefore wait until
// every boundary has been revealed, the menu has hydrated (it says so itself: the menu streams in a boundary of its
// own, and the browser can go idle before React gets to it) and the browser has gone idle.

/** React's markers for a boundary still pending ("$?") or queued for its reveal ("$~"). */
const PENDING = new Set(["$?", "$~"]);
/** Give up waiting after this long (a boundary that never resolves must not keep the sidebar locked for good). */
const MAX_WAIT_MS = 10_000;
const POLL_MS = 50;
const IDLE_TIMEOUT_MS = 1_000;
/** Set on <html> once settled: the page's own readiness signal (the e2e tests wait for it). */
export const READY_ATTRIBUTE = "data-sidebar-ready";

// Browser only: the first document settles once per page load; client navigations do not stream it again.
let settled = false;
let waiting: (() => void)[] | null = null;
let menuHydrated = false;

/** The sidebar's menu calls this from an effect: React has hydrated it, and the sidebar around it before it. */
export function markMenuHydrated(): void {
  menuHydrated = true;
}

function revealed(): boolean {
  if (document.readyState === "loading") return false;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_COMMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (PENDING.has((node as Comment).data)) return false;
  }
  return true;
}

function whenIdle(callback: () => void) {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(callback, { timeout: IDLE_TIMEOUT_MS });
  else setTimeout(callback, 100);
}

function settle() {
  settled = true;
  document.documentElement.setAttribute(READY_ATTRIBUTE, "");
  const callbacks = waiting ?? [];
  waiting = null;
  for (const callback of callbacks) callback();
}

function startWatching() {
  const start = Date.now();
  const check = () => {
    if ((menuHydrated && revealed()) || Date.now() - start >= MAX_WAIT_MS) whenIdle(settle);
    else setTimeout(check, POLL_MS);
  };
  check();
}

/** True once the page's streamed content has all been revealed and hydrated. False on the server. */
export function isStreamSettled(): boolean {
  return settled;
}

/** Calls `callback` once the stream has settled (straight away when it already has). Returns a cancel function. */
export function onStreamSettled(callback: () => void): () => void {
  if (settled) {
    callback();
    return () => {};
  }
  if (waiting) waiting.push(callback);
  else {
    waiting = [callback];
    startWatching();
  }
  return () => {
    if (waiting) waiting = waiting.filter((c) => c !== callback);
  };
}
