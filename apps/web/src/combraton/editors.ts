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

/** Why there are none, in the order in which the person can do something about it. */
export function noEditorsOf({
  resolution: { state, isResolved },
  isAllowed,
  isKnown,
}: {
  readonly resolution: RemoteOpenResolution;
  readonly isAllowed: boolean;
  /** Whether the server has told which programs it has. */
  readonly isKnown: boolean;
}): Host["noEditors"] {
  if (!isResolved || !isKnown) return "notKnown";
  if (state.mode !== "local-exec") return "away";
  return isAllowed ? "noneFound" : "notAllowed";
}

/** The programs of the computer on which this server runs, when the page is on it too. */
export function useEditors(environmentId: EnvironmentId): Pick<Host, "editors" | "noEditors"> {
  const known = useServerConfigs().get(environmentId)?.availableEditors;
  const available = known ?? none;
  const [chosen, choose] = usePreferredEditor(available);
  const resolution = useRemoteOpenResolution(environmentId);
  const isAllowed = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  return {
    editors: editorsOf({
      resolution,
      isAllowed,
      available,
      chosen,
      platform: navigator.platform,
      choose,
      ask: callsFor(environmentId).openInProgram,
    }),
    noEditors: noEditorsOf({ resolution, isAllowed, isKnown: known !== undefined }),
  };
}
