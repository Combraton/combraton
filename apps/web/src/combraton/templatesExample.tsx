// The templates page for tests, with the app's real addresses and its real question on the way out.
import { type Calls, CallsContext, HostContext, NameTipContext } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { LeaveGuard } from "./LeaveGuard";
import { nameTip } from "./NameTip";
import { templateOf, templateSearchOf } from "./templateAddress";

/** A button by its whole name, or by a part of it. */
export const button = (name: string | RegExp) =>
  page.getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
/** The name of the template that is open. */
export const nameField = () => page.getByRole("textbox", { name: "Template name" });
/** The question before something is lost. */
export const question = () => page.getByRole("dialog", { name: "Leave without saving?" });

function Templates({ calls, projectId }: { readonly calls: Calls; readonly projectId: string }) {
  const router = useRouter();
  const search = useRouterState({ select: ({ location }) => location.search });
  const host = {
    ...fakeHost(() => undefined),
    LeaveGuard,
    openProject: (...[, , template]: Parameters<ReturnType<typeof fakeHost>["openProject"]>) => {
      const place = Object.entries(templateSearchOf(template ?? null));
      const query = new URLSearchParams(place).toString();
      const isHere = template?.id === templateOf({ ...router.latestLocation.search })?.id;
      const go = isHere ? router.history.replace : router.history.push;
      go(query === "" ? "/" : `/?${query}`);
    },
    leaveTemplate: () => router.history.replace("/"),
  };
  return (
    <HostContext value={host}>
      <NameTipContext value={nameTip}>
        <CallsContext value={calls}>
          <div className="flex h-[900px] flex-col bg-background text-foreground">
            <ProjectScreen
              projectId={projectId}
              page="templates"
              template={templateOf({ ...search })}
            />
          </div>
        </CallsContext>
      </NameTipContext>
    </HostContext>
  );
}

let opened = 0;

interface Options {
  /** Each has a project of its own otherwise, because a window keeps what is not saved. */
  readonly projectId?: string;
  /** What the server answers differently from the example. */
  readonly answers?: (example: Calls) => Partial<Calls>;
}

/** The templates of an example, or one of them, with what was sent to be saved. */
export async function openTemplates(
  example: string,
  template: string | null,
  { projectId = `project-${(opened += 1)}`, answers = () => ({}) }: Options = {},
) {
  const saved: Parameters<Calls["saveTemplate"]>[0][] = [];
  const usual = callsOf(example);
  const all = { ...usual, ...answers(usual) };
  const calls: Calls = {
    ...all,
    saveTemplate: (input) => {
      saved.push(input);
      return all.saveTemplate(input);
    },
  };
  await page.viewport(1440, 900);
  const at = template === null ? "/" : `/?template=${template}`;
  const screen = await render(<Templates calls={calls} projectId={projectId} />, { router: at });
  const address = () => screen.router?.history.location.search ?? "";
  return { saved, address, screen, [Symbol.asyncDispose]: () => screen[Symbol.asyncDispose]() };
}
