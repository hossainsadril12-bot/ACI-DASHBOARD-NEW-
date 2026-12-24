"use client"

import * as React from "react"
import { cn } from "cn"
import { Eye, EyeOff } from "lucide-react"
import { Input } from "@/components/ui/input"

/** The shared Input for a password, with a button at its right end that shows or hides the typed text. */
function PasswordInput({ className, disabled, ref, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  const [shown, setShown] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)
  React.useImperativeHandle(ref, () => inputRef.current as HTMLInputElement)

  React.useEffect(() => {
    const input = inputRef.current
    if (!input) return
    const hide = () => {
      // Set on the box itself first: the browser saves passwords and form history before React draws again.
      input.type = "password"
      setShown(false)
    }
    const form = input.form
    form?.addEventListener("submit", hide, true)
    return () => {
      form?.removeEventListener("submit", hide, true)
      // Next keeps a page you left alive, with its state: it must not come back with the password on screen.
      hide()
    }
  }, [])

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
        onClick={() => setShown(!shown)}
        className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 max-sm:right-0 max-sm:size-11 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
      >
        <Icon aria-hidden className="size-4" />
      </button>
    </div>
  )
}

export { PasswordInput }
