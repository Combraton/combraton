// Where a drawing that is larger than its place puts what it says of itself, and its zoom buttons.
// Only the drawing knows which cards are in sight, and all of these places stand outside of it.
import { createContext, type ReactNode, use, useMemo, useState } from "react";

type Place = HTMLElement | null;

interface LargePlaces {
  /** In the line over a run, in the place of the words about it. */
  readonly run: Place;
  /** A line of its own at the top of the ground, for a drawing that has no run. */
  readonly line: Place;
  readonly bar: Place;
  readonly zoom: Place;
}

const noPlaces: LargePlaces = { run: null, line: null, bar: null, zoom: null };

type SetPlace = (place: Place) => void;

const PlacesContext = createContext(noPlaces);
const SetContext = createContext<Readonly<Record<keyof LargePlaces, SetPlace>> | null>(null);

/** Goes around a drawing, the lines over it and the bar under it. */
export function LargePlacesAround({ children }: { readonly children: ReactNode }) {
  const [places, setPlaces] = useState(noPlaces);
  const set = useMemo(() => {
    const at =
      (name: keyof LargePlaces): SetPlace =>
      (place) =>
        setPlaces((now) => ({ ...now, [name]: place }));
    return { run: at("run"), line: at("line"), bar: at("bar"), zoom: at("zoom") };
  }, []);
  return (
    <SetContext value={set}>
      <PlacesContext value={places}>{children}</PlacesContext>
    </SetContext>
  );
}

/** The places, for the drawing. One that is not on the page is `null`. */
export const useLargePlaces = (): LargePlaces => use(PlacesContext);

/**
 * Asks something of the page as it is without what a large drawing says of itself. While it asks, the
 * line and its button take no room, and nothing of that is ever painted. Whether they stand there must
 * not hang on the room that they take, or they would come and go without end. Each part that changes
 * with the line is marked by itself, because a mark on the page would cost the styles of every card.
 */
export function withoutLine<Answer>(page: HTMLElement, ask: () => Answer): Answer {
  // A place that scrolls can be higher for this moment, and would then lose where it was scrolled to.
  const scrolled = [...page.querySelectorAll(".overflow-auto")]
    .filter(({ scrollTop }) => scrollTop > 0)
    .map((place) => [place, place.scrollTop] as const);
  const parts = page.querySelectorAll("[data-with-line]");
  for (const part of parts) part.setAttribute("data-bare", "");
  const answer = ask();
  for (const part of parts) part.removeAttribute("data-bare");
  for (const [place, top] of scrolled) if (place.scrollTop !== top) place.scrollTop = top;
  return answer;
}

/** In the line over a run. It is empty while the whole drawing is in sight. */
export const RunLinePlace = () => (
  <div
    ref={use(SetContext)?.run}
    data-with-line
    className="peer @container/large min-w-0 flex-[1_1_12rem] empty:hidden data-bare:absolute"
  />
);

/** A line of its own at the top of the ground. It is empty over a drawing that fits. */
export const LinePlace = () => (
  <div
    ref={use(SetContext)?.line}
    data-large-line
    data-with-line
    className="@container/large -mx-3 -mt-2.5 empty:hidden data-bare:absolute"
  />
);

/** In the bar of a run: the place of the button that shows who is at work. */
export const AtWorkPlace = () => (
  <span ref={use(SetContext)?.bar} data-with-line className="contents data-bare:*:absolute" />
);

/** In the line over a drawing: the place of the zoom buttons where they would lie on a card. */
export const ZoomPlace = () => <div ref={use(SetContext)?.zoom} className="ms-auto empty:hidden" />;
