"use client";

import { useEffect } from "react";
import { BRAND_COOKIE, KEEP_SECONDS, MONTH_COOKIE } from "@/lib/view-cookies";

/**
 * Stores the month (and brand) of the page on screen, so the next refresh or menu click opens the same view.
 * It runs only when the page is really shown, never for a background prefetch.
 */
export function RememberView({ month, brandId }: { month: string; brandId?: number }) {
  useEffect(() => {
    const keep = `; path=/; max-age=${KEEP_SECONDS}; samesite=lax`;
    document.cookie = `${MONTH_COOKIE}=${month}${keep}`;
    document.cookie = brandId ? `${BRAND_COOKIE}=${brandId}${keep}` : `${BRAND_COOKIE}=; path=/; max-age=0`;
  }, [month, brandId]);
  return null;
}
