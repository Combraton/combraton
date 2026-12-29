import { MoonIcon, SunIcon } from "lucide-react";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Keyboard } from "./keyboard.tsx";
import { useKeyHint, usePageKeys } from "./page-keys.tsx";

/**
 * The two small buttons at the right end of the top line: light or dark, and the list of keys. They
 * are left out where that line is short, such as on a phone; where it `isShort` for its links, only
 * the list of keys. Both are in the settings too.
 */
export function Corner({ isShort = false }: { readonly isShort?: boolean }) {
  const { look } = useHost();
  const hint = useKeyHint();
  const [isOpen, setOpen] = useState(false);
  usePageKeys("workflowPageOpen", {
    "appearance.lightOrDark": look.change,
    "navigation.keyboard": () => setOpen(true),
  });
  const other = look.isDark ? "Light theme" : "Dark theme";
  const button = "size-8.5! @max-2xl:hidden";
  return (
    <>
      <Button
        size="icon"
        className={`ms-1 ${button}`}
        aria-label={other}
        title={`${other}${hint("appearance.lightOrDark")}`}
        onClick={look.change}
      >
        {look.isDark ? <SunIcon aria-hidden /> : <MoonIcon aria-hidden />}
      </Button>
      {isShort ? null : (
        <Button
          size="icon"
          className={`text-sm ${button}`}
          aria-label="Keyboard"
          title={`Keyboard${hint("navigation.keyboard")}`}
          onClick={() => setOpen(true)}
        >
          ?
        </Button>
      )}
      {isOpen ? <Keyboard onClose={() => setOpen(false)} /> : null}
    </>
  );
}
