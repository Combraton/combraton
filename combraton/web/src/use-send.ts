import type { CallError } from "@combraton/drawing/views";

import { useLost } from "./parts/lost.ts";
import { asCallError } from "./problems.ts";
import { useStateFor } from "./use-state-for.ts";

/** What a button knows about what it sent. */
export interface Sending {
  /** The server has not answered yet, or has said yes, or the page lost its connection. Do not send. */
  readonly off: boolean;
  readonly sent: boolean;
  readonly problem: CallError | null;
  readonly send: (ask: () => Promise<unknown>) => Promise<boolean>;
}

interface State {
  readonly busy: boolean;
  readonly sent: boolean;
  readonly problem: CallError | null;
}

const idle: State = { busy: false, sent: false, problem: null };

/**
 * Sends what a button asks for, once, and keeps why it did not work. `about` is for a button that stays
 * on the page while it comes to speak of something else, which nobody sent yet.
 */
export function useSend(about = ""): Sending {
  const [{ busy, sent, problem }, setState] = useStateFor(about, idle);
  const isLost = useLost() !== null;
  const send = async (ask: () => Promise<unknown>) => {
    setState({ ...idle, busy: true });
    try {
      await ask();
      setState({ ...idle, sent: true });
      return true;
    } catch (error) {
      setState({ ...idle, problem: asCallError(error) });
      return false;
    }
  };
  return { off: busy || sent || isLost, sent, problem, send };
}
