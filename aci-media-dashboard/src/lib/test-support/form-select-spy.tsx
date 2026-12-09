import { createElement } from "react";
import { vi } from "vitest";
import type { FormSelectProps } from "@/components/ui/form-select";

// Unit-test helper: FormSelect's list is not in static markup (the popup is closed), so this records the props each
// FormSelect got while the real component still renders (trigger, hidden input, label).
// Use: vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule()); (a static import hoists too late)
// then renderSpied(() => renderToStaticMarkup(...)).

const seen: FormSelectProps[] = [];

export async function spyModule() {
  const actual = await vi.importActual<typeof import("@/components/ui/form-select")>("@/components/ui/form-select");
  return {
    ...actual,
    FormSelect: (p: FormSelectProps) => {
      seen.push(p);
      return createElement(actual.FormSelect, p);
    },
  };
}

export function renderSpied(render: () => string) {
  seen.length = 0;
  const html = render();
  const all = [...seen];
  const props = (name: string) => {
    const p = all.find((x) => x.name === name || x["aria-label"] === name);
    if (!p) throw new Error(`no FormSelect "${name}"`);
    return p;
  };
  /** [value, label] pairs of one select, groups flattened. */
  const options = (name: string): [string, unknown][] => {
    const p = props(name);
    return (p.groups ? p.groups.flatMap((g) => g.options) : (p.options ?? [])).map((o) => [o.value, o.label]);
  };
  return { html, props, options, all };
}

/** Value of the hidden input that carries a select's name. */
export const hiddenValue = (html: string, name: string) => {
  const tag = [...html.matchAll(/<input[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(`name="${name}"`));
  return tag?.match(/value="([^"]*)"/)?.[1];
};
