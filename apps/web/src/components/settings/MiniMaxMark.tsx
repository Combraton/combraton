import type { Icon } from "../Icons";

/** The mark of MiniMax in our own drawing: a sound wave in the colour of the text beside it. */
export const MiniMaxMark: Icon = (props) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    {...props}
  >
    <path d="M2.5 10.5v3M6.3 6.5v11M10.1 3v13M13.9 8v13M17.7 6.5v11M21.5 10.5v3" />
  </svg>
);
