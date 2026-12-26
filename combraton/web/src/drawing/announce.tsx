import { useState } from "react";

import { type CardModel, changesSentence } from "./cards.ts";

/** Says a change of state once, for people who do not see the drawing. */
export function Announce({ cards }: { readonly cards: readonly CardModel[] }) {
  const key = cards.map((card) => card.state?.word).join("|");
  const [seen, setSeen] = useState({ key, cards, said: "" });
  // Adjusted while drawing, so that the sentence is there with the change it names.
  if (seen.key !== key) {
    setSeen({ key, cards, said: changesSentence(seen.cards, cards) ?? seen.said });
  }
  return (
    <p role="status" className="sr-only">
      {seen.said}
    </p>
  );
}
