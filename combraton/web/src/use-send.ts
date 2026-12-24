import type { CallError } from "@combraton/drawing/views";
import { useState } from "react";

import { asCallError } from "./problems.ts";

/** What a button knows about what it sent. */
export interface Sending {
  /** The server has not answered yet, or has said yes. Do not send again. */
  readonly off: boolean;
  readonly sent: boolean;
  readonly problem: CallError | null;
  readonly send: (ask: () => Promise<unknown>) => Promise<boolean>;
}

interface State {
  readonly busy: boolean;
  readonly sent: boolean;
  /** What the yes was about. */
  readonly about: unknown;
  readonly problem: CallError | null;
}

const idle: State = { busy: false, sent: false, about: null, problem: null };

/**
 * Sends what a button asks for, once, and keeps why it did not work. A yes counts only for `about`:
 * when that changes, the button can be pressed again.
 */
export function useSend(about: unknown = null): Sending {
  const [state, setState] = useState<State>(idle);
  const sent = state.sent && state.about === about;
  const send = async (ask: () => Promise<unknown>) => {
    setState({ ...idle, busy: true });
    try {
      await ask();
      setState({ ...idle, sent: true, about });
      return true;
    } catch (error) {
      setState({ ...idle, problem: asCallError(error) });
      return false;
    }
  };
  return { off: state.busy || sent, sent, problem: state.problem, send };
}
