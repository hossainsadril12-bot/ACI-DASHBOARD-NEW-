// Synthetic Digital data for the 2.2 and 2.4 builder tests. Each ad builds its summary row and its raw sheet row
// together, as the reader does.
import { DCOLS, type DigitalAd, type DigitalData, type DigitalRawRow } from "@/lib/ingest/readers/digital";
import { monthLabel } from "@/lib/ingest/cells";
import type { DigitalSource, Platform } from "./digital";

type Spec = { b: string; m: string | null; content?: string; link?: string; reach?: number; imp?: number; views?: number; eng?: number; clicks?: number; spend?: number };
type Ad = { p: Platform; dig: DigitalAd; raw: DigitalRawRow };

const VIEWS = { Meta: "ThruPlays", YouTube: "TrueView", TikTok: "Video views" } as const;
const SPEND = { Meta: "Spent (USD)", YouTube: "Spent (USD)", TikTok: "Cost" } as const;

export function ad(p: Platform, bz: string, s: Spec): Ad {
  const cells: Record<string, string | number | null> = {
    Brand: s.b, Month: s.m ? monthLabel(s.m) : null, "Content Type": s.content ?? null, "Content Link": s.link ?? null,
    Impressions: s.imp ?? null, [p === "YouTube" ? "Unique User" : "Reach"]: s.reach ?? null, [VIEWS[p]]: s.views ?? null,
    Clicks: s.clicks ?? null, [SPEND[p]]: s.spend ?? null, ...(p === "Meta" ? { "Post Engagements": s.eng ?? null } : {}),
  };
  const link = (s.link ?? "").toLowerCase();
  const p2 = p === "Meta" && link.includes("facebook") ? "Facebook" : p === "Meta" && link.includes("instagram") ? "Instagram" : p;
  const all = { bz, p, b: s.b, m: s.m, content: s.content, link: s.link, reach: s.reach, imp: s.imp, views: s.views, eng: s.eng, clicks: s.clicks, spend: s.spend, p2 };
  const dig = Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined)) as DigitalAd;
  return { p, dig, raw: { bz, m: s.m, r: DCOLS[p].map((h) => cells[h] ?? null) } };
}

export function data(ads: Ad[]): DigitalData {
  const raw: DigitalData["raw"] = { Meta: [], YouTube: [], TikTok: [] };
  for (const a of ads) raw[a.p].push(a.raw);
  return { dig: ads.map((a) => a.dig), raw };
}

export const T = "Toiletries";
const TOILETRIES = data([
  ad("Meta", T, { b: "SkinZen", m: "2026-07", content: "Influencer Reel", link: "https://www.facebook.com/reel/1", reach: 1000, imp: 10000, views: 2000, eng: 300, clicks: 50, spend: 10000 }),
  ad("Meta", T, { b: "SkinZen", m: "2026-08", content: "Static", link: "https://www.instagram.com/p/2", reach: 500, imp: 5000, clicks: 10, spend: 4000 }),
  ad("Meta", T, { b: "Savlon Soap", m: "2026-08", content: "Video", link: "javascript:alert(1)", reach: 800, imp: 4000, views: 1000, clicks: 20, spend: 6000 }),
  ad("Meta", T, { b: "Savlon Soap", m: "2026-08", content: "INFLUENCER static", link: "https://www.instagram.com/p/4", reach: 300, imp: 3000, clicks: 6, spend: 2000 }),
  ad("YouTube", T, { b: "SkinZen", m: "2026-07", content: "Influencer Content 11 Sec", link: "https://www.youtube.com/watch?v=a", reach: 700, imp: 7000, views: 3500, clicks: 14, spend: 7000 }),
  ad("TikTok", T, { b: "Savlon Soap", m: "2026-09", content: "Reel influencer", link: "NA", reach: 900, imp: 9000, views: 4500, clicks: 0, spend: 3000 }),
]);
const HYGIENE = data([
  ad("Meta", "Hygiene", { b: "Freedom", m: "2026-07", content: "Video", link: "https://www.facebook.com/v/9", reach: 100, imp: 2000, views: 500, eng: 40, clicks: 4, spend: 20000 }),
]);

/** Toiletries (6 ads, 4 of them influencer posts) and Hygiene (1 ad). */
export const SOURCES: DigitalSource[] = [
  // A slug unlike the name, so the Business filter is pinned to the slug (the `digital:<slug>` key), never the name.
  { slug: "toiletries-biz", name: "Toiletries", data: TOILETRIES },
  { slug: "hygiene", name: "Hygiene", data: HYGIENE },
];

const FULL: Record<string, string> = { skinzen: "SkinZen Shower Gel", freedom: "Freedom Sanitary Napkin" };
/** The catalog's full names: SkinZen and Freedom have one, Savlon Soap has none (shown as written). */
export const brandOf = (b: string) => (FULL[b.toLowerCase()] ? { name: FULL[b.toLowerCase()] } : null);
