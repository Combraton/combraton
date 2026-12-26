// Saving a template while the person goes on, goes away, or while the connection is lost.
import "../index.css";

import { CallError } from "@combraton/drawing/views";
import { type Calls, outcomeUnknown } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { button, nameField, openTemplates, question } from "./templatesExample";

type Input = Parameters<Calls["saveTemplate"]>[0];
type Listed = Awaited<ReturnType<Calls["listTemplates"]>>["templates"][number];

const useWhen = () => page.getByRole("textbox", { name: "Use it when" });
const saving = () => page.getByRole("dialog", { name: "Leave while it is being saved?" });

// A server that keeps what it gets. It answers only when it is told to, and then maybe not at all.
function heldServer(example: Calls) {
  const added: Listed[] = [];
  const waiting: (() => void)[] = [];
  const isLost = { now: false };
  const listTemplates: Calls["listTemplates"] = async (input) => {
    const { templates, broken } = await example.listTemplates(input);
    const ids = new Set(added.map(({ templateId }) => templateId));
    return {
      templates: [...templates.filter((one) => !ids.has(one.templateId)), ...added],
      broken,
    };
  };
  let made = 0;
  const saveTemplate = async ({ workflow, replaces, share }: Input) => {
    const from = share ? ("project" as const) : ("yours" as const);
    const old = added.find((one) => one.templateId === replaces);
    // One's own that becomes a file of the project gets another name.
    const isSame = replaces !== null && (!old || old.from === from);
    const templateId = isSame ? replaces : `made-${(made += 1)}`;
    const template = { templateId, from, workflow };
    added.splice(0, added.length, ...added.filter((one) => one !== old), template);
    await new Promise<void>((done) => void waiting.push(done));
    if (isLost.now) throw outcomeUnknown();
    return { template, problems: [] };
  };
  const answer = () => waiting.splice(0).forEach((go) => go());
  return { added, isLost, waiting, answer, calls: { listTemplates, saveTemplate } };
}

async function open(template: string | null) {
  let server: ReturnType<typeof heldServer> | undefined;
  const place = await openTemplates("templates", template, {
    answers: (example) => (server = heldServer(example)).calls,
  });
  if (!server) throw new Error("The server was not asked for.");
  const { waiting, answer } = server;
  // Presses Save, and waits until the server has it.
  const save = async () => {
    await button("Save template").click();
    await expect.poll(() => waiting.length).toBe(1);
  };
  return { ...place, ...server, save, answer };
}

describe("a template that is being saved", () => {
  it.each(["build-then-review", "fix-double-messages"])(
    "keeps what is typed meanwhile, and saves it with the next press: %s",
    async (id) => {
      await using place = await open(id);
      await nameField().fill("Mine");
      await place.save();
      await useWhen().fill("Typed while it was being saved.");
      place.answer();
      await expect
        .element(page.getByText("Saved. What you changed since then is not saved yet."))
        .toBeVisible();
      await expect.element(useWhen()).toHaveValue("Typed while it was being saved.");
      await button("Cancel").click();
      await question().getByRole("button", { name: "Stay here" }).click();
      await place.save();
      place.answer();
      await expect.element(page.getByText("Saved “Mine”.")).toBeVisible();
      const [first, second] = place.saved;
      expect(second?.replaces).toBe(place.added[0]?.templateId);
      expect(second?.seen).toEqual(first?.workflow);
      expect(place.added).toHaveLength(1);
      expect(place.added[0]?.workflow.useWhen).toBe("Typed while it was being saved.");
    },
  );

  it("keeps a key that is typed meanwhile", async () => {
    await using place = await open("build-then-review");
    await place.save();
    await button("What should be built?").click();
    const key = page.getByRole("dialog").getByRole("textbox", { name: "Key" });
    await key.fill("wish");
    place.answer();
    await expect.element(button("Save template")).toBeInTheDocument();
    await expect.element(key).toHaveValue("wish");
    await userEvent.keyboard("{Escape}");
    await place.save();
    place.answer();
    await expect.poll(() => place.added[0]?.workflow.blanks[0]?.id).toBe("wish");
  });

  it("keeps a tick at sharing that is set meanwhile, and says that it is not saved", async () => {
    await using place = await open("build-then-review");
    const tick = page.getByRole("checkbox", { name: /^Share it with the project/ });
    await place.save();
    await tick.click();
    place.answer();
    await expect
      .element(page.getByText("Saved. What you changed since then is not saved yet."))
      .toBeVisible();
    await expect.element(tick).toBeChecked();
    await place.save();
    place.answer();
    await expect.element(page.getByText(/^Saved “/)).toBeVisible();
    expect(place.saved[1]).toMatchObject({ share: true, replaces: "made-1" });
    expect(place.added).toMatchObject([{ from: "project" }]);
  });

  it("says so on the way out, and does not fetch the person back", async () => {
    await using place = await open("fix-double-messages");
    await nameField().fill("Mine");
    await place.save();
    await button("Memory").click();
    await expect.element(saving().getByText(/may be saved even if you leave/)).toBeVisible();
    await saving().getByRole("button", { name: "Leave now" }).click();
    await button("Edit Build, then review").click();
    const at = place.address();
    place.answer();
    await nameField().fill("Something else");
    await useWhen().fill("Another use");
    expect(place.address()).toBe(at);
    await expect.element(nameField()).toHaveValue("Something else");
  });
});

describe("a template whose answer was lost", () => {
  it("counts as saved when the server has it, new or old", async () => {
    for (const id of ["build-then-review", "fix-double-messages"]) {
      await using place = await open(id);
      place.isLost.now = true;
      await nameField().fill("Mine");
      await place.save();
      place.answer();
      await expect.element(page.getByRole("status").getByText(/^Saved /)).toBeVisible();
      expect(place.saved).toHaveLength(1);
    }
  });

  it("never goes into a shared one of somebody else that looks the same", async () => {
    let theirs: Listed | undefined;
    const sent: Input[] = [];
    await using place = await openTemplates("templates", "build-then-review", {
      answers: ({ listTemplates }) => ({
        listTemplates: async (input) => {
          const { templates, broken } = await listTemplates(input);
          return { templates: theirs ? [...templates, theirs] : templates, broken };
        },
        // It never arrives, and a colleague shares the same one in that moment.
        saveTemplate: async (input) => {
          theirs ??= { templateId: "theirs", from: "project", workflow: input.workflow };
          sent.push(input);
          throw outcomeUnknown();
        },
      }),
    });
    await button("Save template").click();
    await expect.element(page.getByText(/again to make sure\.$/)).toBeVisible();
    await useWhen().fill("Only for me.");
    await button("Save template").click();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1]).toMatchObject({ replaces: null, share: false });
    await expect.element(useWhen()).toHaveValue("Only for me.");
    expect(place.address()).toContain("build-then-review");
  });

  it("is looked for before it is saved again, so that no second one is made", async () => {
    let isAway = false;
    let calls: ReturnType<typeof heldServer> | undefined;
    await using place = await openTemplates("templates", "build-then-review", {
      answers: (example) => {
        const server = (calls = heldServer(example));
        const listTemplates: Calls["listTemplates"] = (input) =>
          isAway ? Promise.reject(outcomeUnknown()) : server.calls.listTemplates(input);
        return { ...server.calls, listTemplates };
      },
    });
    const server = calls!;
    await nameField().fill("Mine");
    server.isLost.now = true;
    await button("Save template").click();
    await expect.poll(() => server.waiting.length).toBe(1);
    isAway = true;
    server.answer();
    await expect.element(page.getByText(/It may be saved already\./)).toBeVisible();
    await expect.element(page.getByText(/list on the left|no second one/)).not.toBeInTheDocument();
    isAway = false;
    await button("Save template").click();
    await expect.element(page.getByRole("status").getByText(/^Saved /)).toBeVisible();
    expect(place.saved).toHaveLength(1);
    expect(server.added).toHaveLength(1);
  });
});

describe("a shared file that cannot be read any more", () => {
  it("is not called removed, and can be saved when it is mended", async () => {
    await using place = await openTemplates("template-file-broken", "fix-double-messages");
    await nameField().fill("Mine");
    await button("Save template").click();
    await expect
      .element(page.getByText(/^The file of “Mine” cannot be read any more\./))
      .toBeVisible();
    await expect.element(page.getByText(/was removed/)).not.toBeInTheDocument();
    await expect.element(button("Save it as a new one")).toBeVisible();
    await button("Try again").click();
    await expect.element(page.getByText("Saved “Mine”.")).toBeVisible();
    expect(place.saved.map(({ replaces }) => replaces)).toEqual([
      "fix-double-messages",
      "fix-double-messages",
    ]);
  });
});

it("offers to share a template once it would be saved as a new one", async () => {
  let isGone = false;
  await using _ = await openTemplates("templates", "fix-double-messages", {
    answers: ({ listTemplates }) => ({
      listTemplates: async (input) => {
        const { templates, broken } = await listTemplates(input);
        const left = templates.filter(({ templateId }) => templateId !== "fix-double-messages");
        return { templates: isGone ? left : templates, broken };
      },
      saveTemplate: async () => {
        throw new CallError({ reason: "notFound", message: "It is gone.", nextAction: "Look." });
      },
    }),
  });
  const tick = page.getByRole("checkbox", { name: /^Share it with the project/ });
  await nameField().fill("Mine");
  expect(tick.elements()).toEqual([]);
  isGone = true;
  await button("Save template").click();
  await button("Save it as a new one").click();
  await expect.element(tick).toBeVisible();
});
