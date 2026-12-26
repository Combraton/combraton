// The panel above a message box for tests, with the answers of a template as the app keeps them.
import { type Calls, CallsContext, HostContext, useStart } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { projectId } from "@combraton/web/examples/story.ts";
import { StartPanel } from "@combraton/web/start-panel";
import { page } from "vite-plus/test/browser";

/** The name of a template that every project has. */
export const usual = "Build, then review";
/** The first field of that template. */
export const firstQuestion = () => page.getByRole("textbox", { name: "What should be built?" });

const makesWork: Calls["createWork"] = async () => ({ workId: "made" });

/** Message boxes, as the app keeps them in one component. */
export function Boxes({
  boxKey,
  goal,
  listTemplates,
  createWork = makesWork,
}: {
  readonly boxKey: string;
  readonly goal: string;
  readonly listTemplates?: Calls["listTemplates"];
  readonly createWork?: Calls["createWork"];
}) {
  const usualCalls = callsOf("start");
  const lists = listTemplates ?? usualCalls.listTemplates;
  const calls: Calls = { ...usualCalls, createWork, listTemplates: lists };
  const host = fakeHost(() => undefined);
  const start = useStart({ boxKey, createWork, agents: host.agents, projectId, chatId: null });
  const send = () => void start.draw({ goal: "", onlyText: true });
  return (
    <HostContext value={host}>
      <CallsContext value={calls}>
        <StartPanel projectId={projectId} start={start} onDraw={send} goalSoFar={() => goal} />
      </CallsContext>
    </HostContext>
  );
}
