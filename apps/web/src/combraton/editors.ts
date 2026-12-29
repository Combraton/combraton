// The programs in which our screens open a file: the same list and the same choice as in the app.
import {
  AuthOrchestrationOperateScope,
  type EditorId,
  type EnvironmentId,
} from "@combraton-base/contracts";
import type { Ask, Host } from "@combraton/web";

import { editorLabelForPlatform } from "../editorLabels";
import { usePreferredEditor } from "../editorPreferences";
import { type RemoteOpenResolution, useRemoteOpenResolution } from "../remoteOpen";
import { useServerConfigs } from "../state/entities";
import { useEnvironmentScope } from "../state/session";
import { callsFor } from "./calls";

const none: readonly EditorId[] = [];

/** The programs for a page that knows this of its server, or `null` when none can open there. */
export function editorsOf({
  resolution: { state, isResolved },
  isAllowed,
  available,
  chosen,
  platform,
  choose,
  ask,
}: {
  readonly resolution: RemoteOpenResolution;
  readonly isAllowed: boolean;
  readonly available: readonly EditorId[];
  readonly chosen: EditorId | null;
  readonly platform: string;
  readonly choose: (id: EditorId) => void;
  readonly ask: Ask<"openInProgram">;
}): Host["editors"] {
  // A program opens on the computer of the server. From another one, nobody would see it.
  if (state.mode !== "local-exec" || !isResolved || !isAllowed || chosen === null) return null;
  return {
    ready: available.map((id) => ({ id, name: editorLabelForPlatform(id, platform) })),
    chosen,
    choose: (id) => {
      const known = available.find((one) => one === id);
      if (known !== undefined) choose(known);
    },
    open: async ({ where, path, line, program = chosen }) => {
      await ask({ where, path, line, editor: program });
    },
    openFolder: async ({ where, program = chosen }) => {
      await ask({ where, path: null, line: null, editor: program });
    },
  };
}

/** The programs of the computer on which this server runs, when the page is on it too. */
export function useEditors(environmentId: EnvironmentId): Host["editors"] {
  const available = useServerConfigs().get(environmentId)?.availableEditors ?? none;
  const [chosen, choose] = usePreferredEditor(available);
  return editorsOf({
    resolution: useRemoteOpenResolution(environmentId),
    isAllowed: useEnvironmentScope(environmentId, AuthOrchestrationOperateScope),
    available,
    chosen,
    platform: navigator.platform,
    choose,
    ask: callsFor(environmentId).openInProgram,
  });
}
