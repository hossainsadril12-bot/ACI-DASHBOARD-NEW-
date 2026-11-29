import type { Metadata } from "next";
import { CHANNEL_PAGES } from "@/lib/pages/channel";
import { ChannelPage, type Search } from "../channel-page";

export const metadata: Metadata = { title: CHANNEL_PAGES.elec.title };

export default function Page({ searchParams }: { searchParams: Search }) {
  return <ChannelPage sheetKey="elec" searchParams={searchParams} />;
}
