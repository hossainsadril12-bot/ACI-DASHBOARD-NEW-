import { BeingBuilt, beingBuiltMetadata } from "@/components/shell/being-built";

// 7.2 Data Sources and USD rate. The old Settings page moved to /old-settings; the 7.2 page replaces this.
export const metadata = beingBuiltMetadata("/settings");

export default function Page() {
  return <BeingBuilt href="/settings" />;
}
