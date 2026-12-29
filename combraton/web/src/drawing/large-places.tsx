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

/** In the line over a run. It is empty while the whole drawing is in sight. */
export const RunLinePlace = () => (
  <div ref={use(SetContext)?.run} className="peer min-w-0 flex-[1_1_12rem] empty:hidden" />
);

/** A line of its own at the top of the ground. It is empty over a drawing that fits. */
export const LinePlace = () => (
  <div ref={use(SetContext)?.line} data-large-line className="-mx-3 -mt-2.5 empty:hidden" />
);

/** In the bar of a run: the place of the button that shows who is at work. */
export const AtWorkPlace = () => <span ref={use(SetContext)?.bar} className="contents" />;

/** In the line over a drawing: the place of the zoom buttons where they would lie on a card. */
export const ZoomPlace = () => <div ref={use(SetContext)?.zoom} className="ms-auto empty:hidden" />;
