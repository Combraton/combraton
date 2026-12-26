// How our screens reach the server. The app around them fills `Calls`, so nothing here knows it.
import type { CallAnswer, CallError, CallInput, CallName, calls } from "@combraton/drawing/views";
import { createContext, use } from "react";

/** The calls that go on answering until the page stops them. */
export type WatchName = {
  [Name in CallName]: (typeof calls)[Name]["stream"] extends true ? Name : never;
}[CallName];

/** The calls with one answer. */
export type AskName = Exclude<CallName, WatchName>;

/** One call with one answer. When it fails, the promise is rejected with a `CallError`. */
export type Ask<Name extends CallName> = (input: CallInput<Name>) => Promise<CallAnswer<Name>>;

/**
 * One watching call. `onProblem` says that updates have stopped, for example because the connection
 * is lost. The next update means that all is well again. The answer is the function that stops it.
 */
export type Watch<Name extends CallName> = (
  input: CallInput<Name>,
  onUpdate: (update: CallAnswer<Name>) => void,
  onProblem: (problem: CallError) => void,
) => () => void;

/** Every call of the list in `@combraton/drawing/views`, for one server. */
export type Calls = { readonly [Name in AskName]: Ask<Name> } & {
  readonly [Name in WatchName]: Watch<Name>;
};

/** Gives the calls to every screen below it. */
export const CallsContext = createContext<Calls | null>(null);

/** Whether the server can be reached now. When it can again, a screen asks anew what had failed. */
export const ConnectedContext = createContext(true);

/** The calls to the server of the work or project on screen. */
export function useCalls(): Calls {
  const found = use(CallsContext);
  if (found === null) throw new Error("A screen that calls the server needs a CallsContext.");
  return found;
}
