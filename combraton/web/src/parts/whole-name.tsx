// A name that one line may cut, shown whole when the person asks for it.
import { createContext, type ReactElement, use } from "react";

/**
 * How wide a name in the top line can get. It is the same above a chat and above its drawing, which
 * have other links, so that the switch after it stays where it is.
 */
export const nameWidth = "max-w-[max(20rem,22vw)]";

/** Puts the app's tooltip with `name` around `children`. */
export type NameTip = (name: string, children: ReactElement) => ReactElement;

/** Gives the screens the app's tooltip. Without one, as in the examples, the name stands alone. */
export const NameTipContext = createContext<NameTip | null>(null);

/** `children` with the app's tooltip around it, when the app has given one. */
export function WholeName({
  name,
  children,
}: {
  readonly name: string;
  readonly children: ReactElement;
}) {
  const tip = use(NameTipContext);
  return tip === null ? children : tip(name, children);
}
