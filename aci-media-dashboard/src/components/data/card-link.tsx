import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * Lift for a card that is wholly a link: 2px up, a lighter navy shadow (MENU_POPUP's family) and a tinted border, 200ms ease.
 * Tailwind 4 moves it with `translate`, so that is what transitions. Under reduced motion it never moves and changes at once.
 */
export const CARD_LIFT =
  "transition-[translate,box-shadow,border-color] duration-200 ease-[ease] motion-safe:hover:-translate-y-0.5 hover:border-ring/30 hover:shadow-[0_8px_20px_-8px_rgb(14_42_71/0.16),0_1px_4px_rgb(14_42_71/0.05)] dark:hover:shadow-[0_8px_20px_-8px_rgb(0_0_0/0.45)] motion-reduce:transition-none";

/** Wix-style "View …" link in the top-right corner of a card. */
export function CardLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline">
      {children}
      <ArrowRight className="size-3.5" aria-hidden />
    </Link>
  );
}
