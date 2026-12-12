import { useSyncExternalStore } from "react"
import { PHONE_QUERY, type PhoneMedia } from "./table-phone"

// The phone query (under 640 px) as React state, for a part drawn on a phone only. The server, and so the first
// client paint, answer "not a phone"; a phone then draws the part right after hydration. 5.3's lines use it for their
// Show all cells: 2,956 lines under Show all, each subscribed, so they share one listener on one MediaQueryList.

/** The phone query's answer and its change events, over one shared listener on the query `media` returns. */
export function phoneStore(media: () => PhoneMedia | null) {
  const listeners = new Set<() => void>()
  let watched: PhoneMedia | null = null
  const changed = () => listeners.forEach((fn) => fn())
  return {
    subscribe(fn: () => void): () => void {
      if (listeners.size === 0) {
        watched = media()
        watched?.addEventListener("change", changed)
      }
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
        if (listeners.size > 0) return
        watched?.removeEventListener("change", changed)
        watched = null
      }
    },
    isPhone: () => media()?.matches ?? false,
  }
}

let query: PhoneMedia | null | undefined
/** The browser's phone query, made once (null without matchMedia). */
const browserMedia = (): PhoneMedia | null => {
  if (query === undefined) query = typeof window.matchMedia === "function" ? window.matchMedia(PHONE_QUERY) : null
  return query
}
const store = phoneStore(browserMedia)
const onServer = () => false

/** True while the page is under 640 px; false on the server and in the first client paint. */
export function usePhone(): boolean {
  return useSyncExternalStore(store.subscribe, store.isPhone, onServer)
}
