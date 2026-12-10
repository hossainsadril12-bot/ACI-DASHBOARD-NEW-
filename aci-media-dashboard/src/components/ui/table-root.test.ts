import { describe, expect, it } from "vitest";
import { createRef, type ComponentProps } from "react";
import type { Table } from "./table";

type Container = NonNullable<ComponentProps<typeof Table>["container"]>;

describe("table container props", () => {
  it("take no ref: the scroll box's ref is the table's own (for the gliding highlight), so a caller's would be dropped", () => {
    // @ts-expect-error `ref` is not a container prop (checked by tsc --noEmit)
    const box: Container = { ref: createRef<HTMLDivElement>(), className: "max-h-[640px]" };
    expect(box.className).toBe("max-h-[640px]");
  });
});
