import type { SVGProps } from "react";

import drawing from "../../../../combraton/brand/mark.svg?raw";

const CROSSED_LINES = / d="([^"]+)"/.exec(drawing)?.[1];

/** Our mark, drawn from `combraton/brand/mark.svg` in the colour of the text around it. */
export function CombratonMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      viewBox="2.9 4.9 18.2 14.2"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    >
      <path d={CROSSED_LINES} />
    </svg>
  );
}
