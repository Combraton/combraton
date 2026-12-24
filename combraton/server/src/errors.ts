import { CallError } from "@combraton/drawing/views";

/** What a call answers as long as nobody has built it. */
export const notBuiltYet = () =>
  new CallError({
    reason: "notBuiltYet",
    message: "This part of Combraton is not built yet.",
    nextAction: "Use a normal chat for now.",
  });
