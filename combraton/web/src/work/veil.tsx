import { keepsWords } from "./keeps-words.ts";

/**
 * Dims the drawing under a panel that lies over it. A press on it closes that panel, but never one with
 * words in it that would be lost. The keyboard has the button in the panel for the same.
 */
export function Veil({ onPress }: { readonly onPress: (() => void) | null }) {
  return (
    <div
      data-veil
      aria-hidden
      className="absolute inset-0 z-15 bg-(--veil)"
      onClick={({ currentTarget: { parentElement } }) => {
        if (parentElement !== null && !keepsWords(parentElement)) onPress?.();
      }}
    />
  );
}
