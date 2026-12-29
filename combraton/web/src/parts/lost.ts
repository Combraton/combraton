// Whether the page has lost its connection. Then nothing can be sent, and a clock would tell more than
// the page knows.
import { createContext, use } from "react";

/** When the page of a piece of work lost its connection, such as "10:42" or "10:42 yesterday". `null` while it has one. */
export const LostContext = createContext<string | null>(null);

/** Since when nothing new came in, or `null` while the page is connected. */
export const useLost = (): string | null => use(LostContext);
