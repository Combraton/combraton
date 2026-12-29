// One picture out of the bytes that the server sent.
import type { ShownPicture } from "@combraton/drawing/views";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const wish = "(prefers-reduced-motion: reduce)";
const onWish = (listener: () => void) => {
  const asked = matchMedia(wish);
  asked.addEventListener("change", listener);
  return () => asked.removeEventListener("change", listener);
};

/** The longest side of a picture that stands still. The panel is never that wide. */
const LONGEST_SIDE = 1600;

interface ImageProps extends Pick<ShownPicture, "width" | "height"> {
  readonly source: string;
  /** What a screen reader says of it. */
  readonly name: string;
  readonly onBroken: (isBroken: true) => void;
}

// It has its room before it is drawn, from its width and height, so that nothing jumps under it.
const look = "block h-auto max-h-80 max-w-full object-contain";

// Drawn on a canvas, a picture that moves is only its first one.
function Still({ source, name, width, height, onBroken }: ImageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      const on = canvas.current;
      on?.getContext("2d")?.drawImage(image, 0, 0, on.width, on.height);
    };
    image.onerror = () => onBroken(true);
    image.src = source;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [source, onBroken]);
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={name}
      width={Math.max(1, Math.round(width * scale))}
      height={Math.max(1, Math.round(height * scale))}
      className={look}
    />
  );
}

/** The picture in its own size, or smaller where it has no room. It stands still for who asked for that. */
export function PictureImage({
  picture: { type, data, width, height },
  name,
}: {
  readonly picture: ShownPicture;
  readonly name: string;
}) {
  const [isBroken, setBroken] = useState(false);
  const isStill = useSyncExternalStore(
    onWish,
    () => matchMedia(wish).matches,
    () => true,
  );
  if (isBroken) return <p className="p-3 text-[0.8125rem]">This picture is damaged.</p>;
  const props: ImageProps = {
    source: `data:${type};base64,${data}`,
    name,
    width,
    height,
    onBroken: setBroken,
  };
  // Of the four kinds, only this one never moves.
  if (isStill && type !== "image/jpeg") return <Still {...props} />;
  return (
    <img
      src={props.source}
      alt={name}
      width={width}
      height={height}
      onError={() => setBroken(true)}
      className={look}
    />
  );
}
