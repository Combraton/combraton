// How much of the drawing the strip and the bar may hide: then they scroll inside. 5.5rem is what the
// top line and the edges have of the window. In a small window, and with large letters, it is less.

/** Everything over the drawing: 45% of its place, and 40% where that is low. */
export const topRoom =
  "max-h-[max(7rem,(100dvh-5.5rem)*0.4,min((100dvh-5.5rem)*0.45,100dvh-21.5rem))]";

/** The strip alone, with room below it for the quiet line. */
export const stripRoom =
  "max-h-[max(6rem,(100dvh-5.5rem)*0.4-5rem,min((100dvh-5.5rem)*0.45-5rem,100dvh-26.5rem))]";

/** The bar: 40%, and 34% where the place is low. Never less than Run and one line of words need. */
export const barRoom =
  "max-h-[max(6.5rem,(100dvh-5.5rem)*0.34,min((100dvh-5.5rem)*0.4,100dvh-21.5rem))]";
