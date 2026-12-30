// What was typed and not saved holds back a close, also after the person went to another page.
import "../index.css";

import type { ProjectView } from "@combraton/drawing/views";
import { type Calls, CallsContext, HostContext } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { SaveNote } from "@combraton/web/save-note";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { aMoment, liveExample, openPlan } from "./liveExample";
import { isHeldBack, places } from "./unsavedPlaces";

const open = async (at: "setup" | "rules" | "memory", calls = callsOf(at)) => {
  await page.viewport(900, 900);
  return render(
    <HostContext value={{ ...fakeHost(() => undefined), projectName: () => "Fernpost" }}>
      <CallsContext value={calls}>
        <ProjectScreen projectId="pickup" page={at} />
      </CallsContext>
    </HostContext>,
  );
};

const notes = { name: /^notes\.local\.md/ };
type Screen = Awaited<ReturnType<typeof open>>;
const rules = (screen: Screen) => screen.getByRole("textbox", { name: "Your rules for drawing" });
const saveRules = (screen: Screen) => screen.getByRole("button", { name: "Save rules" });
const saveAnswer = (screen: Screen) => screen.getByRole("button", { name: "Save answer" });

it("names the drawing rules until they are as they were", async () => {
  {
    await using screen = await open("rules");
    const text = rules(screen);
    const before = (text.element() as HTMLTextAreaElement).value;
    await text.fill(`${before} And more.`);
    await expect.poll(places).toEqual(["Your rules for drawing in Fernpost"]);
    await text.fill(before);
    await expect.poll(places).toEqual([]);
    await text.fill(`${before} And more.`);
  }
  await using _ = await open("memory");
  expect(places()).toEqual(["Your rules for drawing in Fernpost"]);
  expect(isHeldBack()).toBe(true);
});

it("names the setup until it is saved, also when a tick went there and back meanwhile", async () => {
  let answer = () => {};
  const calls = {
    ...callsOf("setup"),
    saveProjectSetup: () => new Promise<object>((done) => (answer = () => done({}))),
  };
  {
    await using screen = await open("setup", calls);
    await screen.getByRole("checkbox", notes).click();
  }
  expect(places()).toContain("Before a run in Fernpost");

  await using screen = await open("setup", calls);
  await expect.element(screen.getByRole("checkbox", notes)).toBeChecked();
  await saveAnswer(screen).click();
  await screen.getByRole("checkbox", notes).click();
  await screen.getByRole("checkbox", notes).click();
  expect(places()).toContain("Before a run in Fernpost");
  answer();
  await expect.poll(places).not.toContain("Before a run in Fernpost");
});

it("lets go of a setup that was never asked for once it is as suggested again", async () => {
  await using screen = await open("setup", callsOf("setup-never-asked"));
  expect(places()).not.toContain("Before a run in Fernpost");
  await screen.getByRole("checkbox", notes).click();
  await expect.poll(places).toContain("Before a run in Fernpost");
  await screen.getByRole("checkbox", notes).click();
  await expect.poll(places).not.toContain("Before a run in Fernpost");
});

// A server that keeps what it is sent, but only once the test lets it.
function slowServer(at: "setup" | "rules") {
  const base = callsOf(at);
  let kept: Partial<ProjectView> = {};
  let arrive = () => {};
  const keep = (next: Partial<ProjectView>) =>
    new Promise<object>((done) => {
      arrive = () => {
        kept = next;
        done({});
      };
    });
  const calls: Calls = {
    ...base,
    getProject: async (input) => ({ ...(await base.getProject(input)), ...kept }),
    saveProjectSetup: ({ setup }) => keep({ setup }),
    saveDrawingRules: ({ text }) => keep({ drawingRules: text }),
  };
  return { calls, arrive: () => arrive() };
}

it("keeps the rules that went back to the old text while others were being saved", async () => {
  const { calls, arrive } = slowServer("rules");
  const { drawingRules: before } = await calls.getProject({ projectId: "pickup" });
  {
    await using screen = await open("rules", calls);
    const text = rules(screen);
    await text.fill("Others.");
    await saveRules(screen).click();
    await text.fill(before);
  }
  await using screen = await open("rules", calls);
  await aMoment();
  arrive();
  await expect.element(rules(screen)).toHaveValue(before);
  await expect.element(screen.getByText("Not saved yet.")).toBeVisible();
  await expect.element(saveRules(screen)).toBeEnabled();
  expect(places()).toEqual(["Your rules for drawing in Fernpost"]);
  await saveRules(screen).click();
  arrive();
  await expect.poll(places).toEqual([]);
});

it("keeps the setup that went back while another one was being saved", async () => {
  const { calls, arrive } = slowServer("setup");
  {
    await using screen = await open("setup", calls);
    await screen.getByRole("checkbox", notes).click();
    await saveAnswer(screen).click();
    await screen.getByRole("checkbox", notes).click();
  }
  await using screen = await open("setup", calls);
  await aMoment();
  arrive();
  await expect.element(screen.getByRole("checkbox", notes)).not.toBeChecked();
  await expect.element(screen.getByText("Not saved yet.")).toBeVisible();
  expect(places()).toEqual(["Before a run in Fernpost"]);
  await saveAnswer(screen).click();
  arrive();
  await expect.poll(places).toEqual([]);
});

// Each field that lives only as long as it is open, with the button that opens it.
it.each([
  {
    example: "done",
    at: { stepId: "plan" },
    opener: "Redo this step",
    field: "What should be different this time?",
    place: "Your note for “Plan the retry rules”",
  },
  {
    example: "could-not-draw",
    field: "Anything to add to your goal? You can leave this empty.",
    place: "Your words to add to the goal",
  },
])("names $field in $example while there are words in it", async (told) => {
  {
    await using screen = await liveExample(told.example).show(told.at);
    if (told.opener) await screen.getByRole("button", { name: told.opener }).first().click();
    const field = screen.getByRole("textbox", { name: told.field }).first();
    await field.fill("  ");
    expect(places()).toEqual([]);
    await field.fill("Ask the shop first");
    await expect.poll(places).toEqual([told.place]);
    await field.fill("");
    await expect.poll(places).toEqual([]);
    await field.fill("Ask the shop first");
    await expect.poll(places).toHaveLength(1);
  }
  // The field is gone with its words, so there is nothing left to go back to.
  expect(places()).toEqual([]);
});

it("keeps the words about a drawing that were not sent, until they are gone", async () => {
  const place = ["Your words in “Change the drawing”"];
  const live = liveExample("edit");
  const field = page.getByRole("textbox", { name: "What should be different?" });
  {
    await using _screen = await live.show();
    await openPlan();
    await field.fill("  ");
    expect(places()).toEqual([]);
    await field.fill("Let Codex review it");
    await expect.poll(places).toEqual(place);
  }
  await aMoment();
  expect(places()).toEqual(place);
  await using _screen = await live.show();
  await openPlan();
  await expect.element(field).toHaveValue("Let Codex review it");
  await field.fill("");
  await expect.poll(places).toEqual([]);
});

it("names a note to a question also where nothing shows it, until its words are gone", async () => {
  const place = ["Your note to “How long should we keep trying to send a pickup message?”"];
  const live = liveExample("question");
  const field = page.getByRole("textbox", { name: "What should be different?" }).first();
  {
    await using screen = await live.show();
    await screen.getByRole("button", { name: "Send it back with a note" }).first().click();
    await field.fill("  ");
    expect(places()).toEqual([]);
    await field.fill("Ask the shop first");
    await expect.poll(places).toEqual(place);
  }
  await aMoment();
  expect(places()).toEqual(place);
  await using _screen = await live.show();
  await expect.element(field).toHaveValue("Ask the shop first");
  await field.fill("");
  await expect.poll(places).toEqual([]);
});

it("keeps a note for another try while the person reads another step, and names it", async () => {
  const live = liveExample("failed");
  await using screen = await live.show({ stepId: "tests" });
  const field = screen.getByRole("textbox", { name: "A note for the new try" });
  await field.fill("Shorter");
  const place = ["Your note for another try of “Notification tests”"];
  await expect.poll(places).toEqual(place);
  await screen.getByRole("button", { name: /^Review the change\./ }).click();
  await expect.element(field).not.toBeInTheDocument();
  expect(places()).toEqual(place);
  await screen.getByRole("button", { name: "Decide what to do" }).click();
  await expect.element(field).toHaveValue("Shorter");
  await field.fill("");
  await expect.poll(places).toEqual([]);
});

it("forgets a note once it was sent", async () => {
  const live = liveExample("failed");
  await using screen = await live.show({ stepId: "tests" });
  await screen.getByRole("textbox", { name: "A note for the new try" }).fill("Shorter");
  await expect.poll(places).toHaveLength(1);
  await screen.getByRole("button", { name: "Send it back with this note" }).click();
  await expect.poll(() => live.sent).toHaveLength(1);
  await expect.poll(places).toEqual([]);
});

it("names a note for the memory once its words are not the ones it began with", async () => {
  await using screen = await render(
    <HostContext value={fakeHost(() => undefined)}>
      <CallsContext value={callsOf("memory")}>
        <SaveNote projectId="pickup" text="Cash only." onClose={() => undefined} />
      </CallsContext>
    </HostContext>,
  );
  const text = screen.getByLabelText("What agents should know");
  await expect.element(text).toHaveValue("Cash only.");
  expect(places()).toEqual([]);
  await text.fill("Cash and cards.");
  await expect.poll(places).toEqual(["Your note for the memory of pickup"]);
  await text.fill("");
  await expect.poll(places).toEqual([]);
  await screen.getByLabelText("Files it is about").fill("src/pay.ts");
  await expect.poll(places).toEqual(["Your note for the memory of pickup"]);
});
