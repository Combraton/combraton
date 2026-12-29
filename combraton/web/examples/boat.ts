// A changed picture for the examples: a boat, whose sail and sky got another colour.
import type { PictureSide, ShownPicture } from "@combraton/drawing/views";

const about = { type: "image/png", width: 160, height: 96, bytes: 143 } as const;

/** The picture before and after its change. */
export const boat: Readonly<Record<PictureSide, ShownPicture>> = {
  before: {
    ...about,
    data: "iVBORw0KGgoAAAANSUhEUgAAAKAAAABgAgMAAADnSZEKAAAADFBMVEXx6+KltLotRlX///81pAHRAAAAPklEQVR42u3VoQ0AIBAEwW+SJmkSEhR5QV4Qgpi1N/4ipL/r4CU4ViAIgqBXuAp7CqzDtpXhvoF1eAoEH8AJ55idf1Ycx9AAAAAASUVORK5CYII=",
  },
  now: {
    ...about,
    data: "iVBORw0KGgoAAAANSUhEUgAAAKAAAABgAgMAAADnSZEKAAAADFBMVEXe6e99prwtRlXWcz5My89qAAAAPklEQVR42u3VoQ0AIBAEwW+SJmkSEhR5QV4Qgpi1N/4ipL/r4CU4ViAIgqBXuAp7CqzDtpXhvoF1eAoEH8AJ55idf1Ycx9AAAAAASUVORK5CYII=",
  },
};
