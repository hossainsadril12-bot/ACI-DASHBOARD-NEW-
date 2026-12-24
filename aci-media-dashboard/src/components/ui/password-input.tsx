"use client"

import * as React from "react"
import { cn } from "cn"
import { Eye, EyeOff } from "lucide-react"
import { Input } from "@/components/ui/input"

/** Hides the text on the box itself, before React draws again: the browser saves passwords and form history first.
 *  The type goes first, so the caller's autocomplete is never on a box that shows its text (see `toggle`). */
function hideText(input: HTMLInputElement, autoComplete: string | undefined) {
  input.type = "password"
  if (autoComplete === undefined) input.removeAttribute("autocomplete")
  else input.setAttribute("autocomplete", autoComplete)
}

/** The shared Input for a password, with a button at its right end that shows or hides the typed text. */
function PasswordInput({ className, disabled, autoComplete, ref, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  const [shown, setShown] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const emptying = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  React.useImperativeHandle(ref, () => inputRef.current as HTMLInputElement)

  const hide = React.useEffectEvent((input: HTMLInputElement) => {
    hideText(input, autoComplete)
    setShown(false)
  })
  /** A password typed but never sent does not wait in a page that was left. A controlled value is its owner's. */
  const empty = React.useEffectEvent((input: HTMLInputElement) => {
    if (props.value === undefined) input.value = ""
  })

  React.useEffect(() => {
    clearTimeout(emptying.current)
    const input = inputRef.current
    if (!input) return
    const onSubmit = () => hide(input)
    // The browser can keep a left document whole and show it again on Back.
    const onPageHide = () => {
      hide(input)
      empty(input)
    }
    const form = input.form
    form?.addEventListener("submit", onSubmit, true)
    window.addEventListener("pagehide", onPageHide)
    return () => {
      form?.removeEventListener("submit", onSubmit, true)
      window.removeEventListener("pagehide", onPageHide)
      // Next keeps a page you left alive, with its state. In development React also runs this effect twice as the box
      // appears: the second run calls the emptying off, so text typed or filled in early stays.
      hide(input)
      emptying.current = setTimeout(() => empty(input))
    }
  }, [])

  const toggle = () => {
    const input = inputRef.current
    if (!input) return
    if (shown) hideText(input, autoComplete)
    // Chromium writes a text box to its session file on disk unless autocomplete is off, so that goes before the type.
    else input.setAttribute("autocomplete", "off")
    setShown(!shown)
  }

  const Icon = shown ? EyeOff : Eye
  return (
    <div className="relative flex w-full">
      <Input
        // Shown text is plain text to the browser: no online spell check, no automatic capitals.
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        {...props}
        ref={inputRef}
        autoComplete={shown ? "off" : autoComplete}
        type={shown ? "text" : "password"}
        disabled={disabled}
        // Room for the button, and no second eye from Edge.
        className={cn(className, "pr-9 max-sm:pr-12 [&::-ms-reveal]:hidden")}
      />
      <button
        type="button"
        aria-label={shown ? "Hide password" : "Show password"}
        disabled={disabled}
        // A mouse or finger press leaves the cursor in the box (and a phone's keyboard open).
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggle}
        className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 max-sm:right-0 max-sm:size-11 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
      >
        <Icon aria-hidden className="size-4" />
      </button>
    </div>
  )
}

export { PasswordInput }
