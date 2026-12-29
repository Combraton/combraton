// The programs of a person's computer, for a test. Nothing opens.
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Programs, type ToShow } from "../src/index.ts";

/** Keeps in `shown` what a program was told to show, the first one first. */
export const layerFakePrograms = (shown: ToShow[]) =>
  Layer.succeed(Programs, { show: (what) => Effect.sync(() => void shown.push(what)) });
