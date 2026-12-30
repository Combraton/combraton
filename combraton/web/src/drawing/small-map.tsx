// A small picture of a whole large drawing, with a frame around what is in sight.
import type { Tone } from "../parts/state-word.tsx";
import type { Box } from "./geometry.ts";
import type { LargeProps } from "./large-line.tsx";
import { useSeenPart } from "./use-seen-part.ts";
import { zoomColumn } from "./view.ts";

const colours: Readonly<Record<Tone, string>> = {
  quiet: "bg-muted-foreground/70",
  stopped: "bg-muted-foreground/70",
  working: "bg-info",
  needsYou: "bg-warning",
  failed: "bg-error",
  proved: "bg-success",
};

// Its size with text of the usual size: the picture, and the room around it.
const most = { width: 104, height: 230 };
const least = 90;
const edge = 9;
const outside = 14;
// The bars of a drawing with a few rows are not larger than this.
const largestScale = 0.14;

// How large the picture is where so much height is free, or `null` where it has no room.
function mapScale(
  { width, height }: { readonly width: number; readonly height: number },
  free: number,
  text: number,
): number | null {
  const room = Math.min(most.height * text, free - 2 * edge);
  if (room < least * text) return null;
  return Math.min((most.width * text) / width, room / height, largestScale * text);
}

const inside = (value: number, all: number) => Math.max(-5, Math.min(value, all + 5));

// The frame never leaves the picture, also while the drawing is moved far away.
function frameOf(part: Box, scale: number, all: { width: number; height: number }) {
  const [left, right] = [
    inside(part.left * scale, all.width),
    inside(part.right * scale, all.width),
  ];
  const [top, bottom] = [
    inside(part.top * scale, all.height),
    inside(part.bottom * scale, all.height),
  ];
  return { left, top, width: Math.max(4, right - left), height: Math.max(4, bottom - top) };
}

/**
 * The picture, over the zoom buttons. It never lies on a card or on the words of a loop: where the
 * drawing reaches under its place it is not there.
 */
export function SmallMap({
  ground,
  layout,
  seen,
  covered,
  cards,
  text,
}: LargeProps & { readonly text: number }) {
  const part = useSeenPart(ground, seen, covered);
  const free = seen.screen.height - covered.top - covered.bottom - zoomColumn.height * text;
  const scale = mapScale(layout, free, text);
  if (scale === null) return null;
  const all = { width: layout.width * scale, height: layout.height * scale };
  const taken = most.width * text + 2 * edge + 2 * outside;
  // In pixels of the drawing: where its right side is, and where the place of the picture begins.
  if (layout.width > part.right - taken / seen.view.scale) return null;
  return (
    <div
      aria-hidden
      data-small-map
      style={{ width: most.width * text + 2 * edge, padding: edge }}
      className="flex justify-center rounded-[10px] border bg-card shadow-card"
    >
      <div className="relative" style={all}>
        {cards.map(({ step, state }) => {
          const place = layout.cards.get(step.id);
          return place ? (
            <span
              key={step.id}
              style={{
                left: place.left * scale,
                top: place.top * scale,
                width: (place.right - place.left) * scale,
                height: Math.max(3, (place.bottom - place.top) * scale - 1),
              }}
              className={`absolute rounded-xs ${state === null ? "bg-line-strong" : colours[state.tone]}`}
            />
          ) : null;
        })}
        <span
          data-frame
          style={frameOf(part, scale, all)}
          className="absolute rounded-md border-2 border-foreground"
        />
      </div>
    </div>
  );
}
