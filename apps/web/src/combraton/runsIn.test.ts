import { expect, it } from "vite-plus/test";

import type { RemoteOpenResolution } from "../remoteOpen";
import { runsInOf } from "./runsIn";

const here: RemoteOpenResolution = { state: { mode: "local-exec" }, isResolved: true };
const away: RemoteOpenResolution = { state: { mode: "remote-unavailable" }, isResolved: true };

it.each([
  ["the Mac app", { resolution: here, isApp: true, isMac: true }, "macApp"],
  ["the app elsewhere", { resolution: here, isApp: true, isMac: false }, "app"],
  [
    "a browser on the same computer",
    { resolution: here, isApp: false, isMac: true },
    "thisComputer",
  ],
  ["a phone", { resolution: away, isApp: false, isMac: false }, "elsewhere"],
  // The app can also show the server of another computer.
  [
    "the Mac app with a server far away",
    { resolution: away, isApp: true, isMac: true },
    "elsewhere",
  ],
  [
    "a page that does not know yet",
    { resolution: { ...here, isResolved: false }, isApp: true, isMac: true },
    "elsewhere",
  ],
] as const)("%s", (_name, known, runsIn) => expect(runsInOf(known)).toBe(runsIn));
