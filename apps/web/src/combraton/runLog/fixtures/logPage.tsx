// The log of all steps in the app's own list, with chats and a run that a test makes up.
import type { OrchestrationV2ProjectedTurnItem } from "@combraton-base/contracts";
import { EMPTY_ENVIRONMENT_THREAD_STATE } from "@combraton-base/client-runtime/state/threads";
import { EnvironmentId, ThreadId } from "@combraton-base/contracts";
import { type Calls, type Host, type LogProps } from "@combraton/web";
import { RegistryContext } from "@effect/atom-react";
import * as Option from "effect/Option";
import { AsyncResult, AtomRegistry } from "effect/reactivity";
import type { ReactNode } from "react";

import { environmentThreadStateAtom } from "../../../state/threads";
import { makeThreadProjectionFixture } from "../../../test-fixtures";
import { liveExample } from "../../liveExample";
import { chatsOfStory, storyCalls } from "./logStory";
import RunLines from "../RunLines";

/** The server of these tests. */
const environmentId = EnvironmentId.make("here");
type Items = readonly OrchestrationV2ProjectedTurnItem[];
type State = typeof EMPTY_ENVIRONMENT_THREAD_STATE;

/** The state of a chat that is loaded with these lines, and that works in `worktreePath`. */
export function stateOf(
  items: Items,
  change: Partial<State> = {},
  worktreePath: string | null = null,
): State {
  const made = makeThreadProjectionFixture();
  const thread = { ...made.thread, worktreePath };
  const data = Option.some({ ...made, thread, visibleTurnItems: [...items] });
  return { ...EMPTY_ENVIRONMENT_THREAD_STATE, data, status: "live", ...change };
}

/** Gives the app these chats, by their id. */
function withChats(chats: Readonly<Record<string, State>>) {
  // Without the option each one would ask the server, and there is none.
  const alone = { skipInitialRun: true };
  const initialValues = Object.entries(chats).map(([chatId, state]) => {
    const atom = environmentThreadStateAtom(environmentId, ThreadId.make(chatId));
    return [atom, AsyncResult.success(state), alone] as const;
  });
  const registry = AtomRegistry.make({ initialValues });
  // The app forgets the state of a chat that nobody reads.
  for (const [atom] of initialValues) registry.mount(atom);
  return (page: ReactNode) => (
    <RegistryContext.Provider value={registry}>{page}</RegistryContext.Provider>
  );
}

const OwnLines = (props: LogProps) => <RunLines environmentId={environmentId} {...props} />;

/** The page of the example `name` with the app's own log, whose chats and calls the test can change. */
export function logPage(
  name: string,
  {
    chats = {},
    calls = {},
    host = {},
  }: {
    readonly chats?: Readonly<Record<string, State>>;
    readonly calls?: Partial<Calls>;
    readonly host?: Partial<Host>;
  } = {},
) {
  const story = Object.fromEntries(
    Object.entries(chatsOfStory((stepId) => `${name}-chat-${stepId}`)).map(
      ([chatId, items]) => [chatId, stateOf(items)] as const,
    ),
  );
  return liveExample(name, () => ({ ...storyCalls(name), ...calls }), {
    host: { RunLines: OwnLines, ...host },
    around: withChats({ ...story, ...chats }),
  });
}
