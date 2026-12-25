import { createContext, type RefObject } from "react";

/** Puts the card of a step in the middle of what is free, at a size that can be read. */
export type ShowCard = (stepId: string) => void;

/** The drawing puts its `ShowCard` here, for who leads to a card from outside of it. */
export const ShowCardContext = createContext<RefObject<ShowCard | null> | null>(null);
