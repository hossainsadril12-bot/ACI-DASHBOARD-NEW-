"use client"

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { mergeProps } from "@base-ui/react/merge-props"
import { Children, cloneElement, createContext, isValidElement, useContext, useId, useRef, type Ref } from "react"
import { SlidingMarker } from "./sliding-marker"

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn(
        "group/tabs flex gap-2 data-horizontal:flex-col",
        className
      )}
      {...props}
    />
  )
}

const tabsListVariants = cva(
  "group/tabs-list isolate inline-flex w-fit items-center justify-center rounded-lg p-[3px] text-muted-foreground group-data-horizontal/tabs:h-10 max-sm:group-data-horizontal/tabs:h-auto group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col data-[variant=line]:rounded-none",
  {
    variants: {
      variant: {
        default: "border border-border bg-accent",
        line: "gap-6 border-b border-border bg-transparent p-0 group-data-horizontal/tabs:h-auto",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

type TabsVariant = NonNullable<VariantProps<typeof tabsListVariants>["variant"]>

/**
 * The list's marker group (one `layoutId` per list) and its variant, for the triggers' sliding marker. No fallback:
 * base-ui refuses a tab outside a Tabs.List (it throws), so every trigger has its own list's group.
 */
const TabsListContext = createContext<{ layoutId: string; variant: TabsVariant } | null>(null)

// The active fill: a raised card in the track, or a 2 px green underline in the line variant.
const MARKER: Record<TabsVariant, string> = {
  default: "-inset-px rounded-md bg-card shadow-xs",
  line: "inset-x-0 bottom-0 h-0.5 bg-primary",
}

function TabsList({
  className,
  variant = "default",
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants>) {
  const id = useId()
  const v = variant ?? "default"
  return (
    <TabsListContext.Provider value={{ layoutId: `${id}-tabs-marker`, variant: v }}>
      <TabsPrimitive.List
        data-slot="tabs-list"
        data-variant={v}
        className={cn(tabsListVariants({ variant: v }), className)}
        {...props}
      />
    </TabsListContext.Provider>
  )
}

/**
 * One ref callback that feeds every given ref (function or object). It returns a cleanup, as React 19 allows: a
 * function ref that returned its own cleanup has that run, any other ref is reset to null.
 */
function mergeRefs(...refs: Array<Ref<unknown> | undefined>) {
  return (node: unknown) => {
    const cleanups = refs.map((ref) => {
      if (typeof ref === "function") {
        const cleanup = ref(node) as unknown
        return typeof cleanup === "function" ? (cleanup as () => void) : () => void ref(null)
      }
      if (ref) {
        ;(ref as { current: unknown }).current = node
        return () => {
          ;(ref as { current: unknown }).current = null
        }
      }
      return () => {}
    })
    return () => cleanups.forEach((c) => c())
  }
}

// The Flight client hands over a lazy wrapper in place of a render element made in a Server Component. Same unwrap as
// base-ui's own (it is not exported): Children.toArray resolves the lazy element; keep the wrapper if it is not one.
function unwrapLazyRender<T>(render: T): T {
  if ((render as { $$typeof?: symbol } | null)?.$$typeof !== Symbol.for("react.lazy")) return render
  const unwrapped = Children.toArray(render as never)[0]
  return isValidElement(unwrapped) ? (unwrapped as T) : render
}

function TabsTrigger({ className, render: renderProp, ...props }: TabsPrimitive.Tab.Props) {
  const render = unwrapLazyRender(renderProp)
  // Keep the merged ref's identity while its inputs hold, so React does not detach and re-attach it on every render.
  const cache = useRef<{ own: unknown; base: unknown; merged: (node: unknown) => () => void } | null>(null)
  const list = useContext(TabsListContext)
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex h-[calc(100%-1px)] max-sm:min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-all group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1 aria-disabled:pointer-events-none aria-disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent dark:group-data-[variant=line]/tabs-list:data-active:border-transparent dark:group-data-[variant=line]/tabs-list:data-active:bg-transparent",
        // The active fill and shadow (or underline) are the sliding marker; the tab keeps the active text colour. The tab
        // is `relative`, the list `isolate` (not each tab), so a fill sliding over another tab stays under its label.
        "data-active:text-foreground",
        "group-data-[variant=line]/tabs-list:h-auto group-data-[variant=line]/tabs-list:flex-none group-data-[variant=line]/tabs-list:rounded-none group-data-[variant=line]/tabs-list:px-0 group-data-[variant=line]/tabs-list:pb-3 group-data-[variant=line]/tabs-list:font-semibold group-data-[variant=line]/tabs-list:text-muted-foreground group-data-[variant=line]/tabs-list:data-active:text-foreground",
        className
      )}
      {...props}
      // Ours wraps the caller's and comes last so nothing in props replaces it: the caller's element or function still
      // renders the tab, and the active tab gets the sliding marker after its children either way.
      render={(tabProps, state) => {
        const marker = state.active && list ? <SlidingMarker layoutId={list.layoutId} slot="tabs-marker" className={MARKER[list.variant]} /> : null
        const children = <>{tabProps.children}{marker}</>
        if (typeof render === "function") return render({ ...tabProps, children }, state)
        if (isValidElement<Record<string, unknown>>(render)) {
          // Like base-ui's own render-prop handling (useRenderElement merges the element's ref into the props ref before it
          // sets the ref): the caller's element ref and base-ui's composed tab ref both receive the node.
          const merged = mergeProps(tabProps, render.props)
          const own = (render.props as { ref?: Ref<unknown> }).ref
          const base = tabProps.ref as Ref<unknown> | undefined
          const hit = cache.current
          const entry = hit && hit.own === own && hit.base === base ? hit : { own, base, merged: mergeRefs(base, own) }
          cache.current = entry
          return cloneElement(render, { ...merged, ref: entry.merged }, children)
        }
        return <button {...tabProps}>{children}</button>
      }}
    />
  )
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("flex-1 text-sm outline-none", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
