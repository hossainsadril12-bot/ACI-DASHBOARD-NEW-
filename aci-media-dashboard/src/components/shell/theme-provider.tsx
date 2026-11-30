"use client";

import type { ReactNode } from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * Light and dark mode: the "dark" class on <html>, remembered per browser under `aci-theme`, the device setting on
 * the first visit. next-themes sets the class from an inline script before the first paint, so there is no flash.
 */
export const THEME_PROPS = {
  attribute: "class",
  storageKey: "aci-theme",
  defaultTheme: "system",
  enableSystem: true,
  disableTransitionOnChange: true,
} as const;

export function ThemeProvider({ children }: { children: ReactNode }) {
  return <NextThemesProvider {...THEME_PROPS}>{children}</NextThemesProvider>;
}
