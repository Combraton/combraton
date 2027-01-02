// "Changed files" beside a normal chat, in the whole app: what each answer changed, with the lines.
import type * as Context from "effect/Context";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The page loads late, and its first transform takes longer than a test may.
import "../components/ChatView";
import { type FakeDriver, PROJECT_ID } from "../../test/fakeEnvironment";
import { answersChange, chatWith, opensFiles, patchOf, type Turn } from "./chatFilesExample";
import { aMoment } from "./liveExample";
import { addressOf, wholeApp } from "./wholeAppExample";

// oxlint-disable-next-line combraton/no-mock-soup-in-tests -- the socket is the only thing replaced, as in the tests of ChatView; the panel is looked at in the real app
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { driverWithPrograms }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("./chatFilesExample"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, driverWithPrograms) };
});

const receipt = `@@ -7,4 +7,3 @@
 <h1>Thank you for your order</h1>
-<p>We are very happy that you chose us.</p>
-<p>Below you find everything you ordered.</p>
+<p>Your order {number} is on its way.</p>
 <table class="lines">
@@ -40 +39 @@
-<p>Bye</p>
+<p>See you</p>
`;
const turns: readonly Turn[] = [
  {
    patches: {
      "emails/receipt.html": patchOf("emails/receipt.html", receipt),
      "emails/receipt.txt": patchOf("emails/receipt.txt", "@@ -1 +1 @@\n-Hello\n+Your order\n"),
    },
  },
  {
    patches: {
      "tests/emails/receipt.test.ts": patchOf(
        "tests/emails/receipt.test.ts",
        "@@ -3 +3 @@\n-first\n+number\n",
      ),
    },
  },
];

const panel = page.getByRole("complementary", { name: "Changed files" });
const row = (name: string) => panel.getByRole("button", { name: new RegExp(`^${name}`) });
const names = () =>
  [...document.querySelectorAll("aside [data-file-name]")].map((one) => one.textContent);
const open = (words: string | RegExp) => page.getByRole("button", { name: words });

const show = (chat: string, count = 2) =>
  wholeApp(addressOf.chat(chat), { threads: [chatWith(chat, count)] });

describe("the button under an answer", () => {
  it("says how many files that answer changed, and opens them beside the chat", async () => {
    using _server = await answersChange("mail", turns);
    await using _screen = await show("mail");
    await expect.element(open("1 file changed")).toBeVisible();
    await open("2 files changed").click();
    await expect.element(panel).toBeVisible();
    await expect.element(panel.getByText("3 files", { exact: true })).toBeVisible();
    await expect
      .element(panel.getByText(/in your project folder\. There is no copy and nothing to merge\./))
      .toBeVisible();
    // In the order of the chat, and the keyboard on the files of this answer.
    expect(names()).toEqual(["receipt.html", "receipt.txt", "receipt.test.ts"]);
    await expect.element(row("receipt.html")).toHaveFocus();
    expect(row("receipt.html").element().textContent).toContain("after your message");
    expect(row("receipt.html").element().textContent).toContain("09:52");
    expect(row("receipt.test.ts").element().textContent).toContain("10:04");
  });

  it("is not there when an answer changed nothing, and when nobody knows", async () => {
    using _server = await answersChange("quiet", [
      { patches: {} },
      { patches: {}, status: "missing" },
    ]);
    await using screen = await show("quiet");
    await expect.element(screen.getByRole("region", { name: "Done" })).toBeVisible();
    await expect.element(open(/files? changed$/)).not.toBeInTheDocument();
  });
});

describe("the panel beside a chat", () => {
  it("shows the lines of that answer, one place first", async () => {
    using server = await answersChange("lines", turns);
    await using _screen = await show("lines");
    await open("2 files changed").click();
    expect(server.asked).toEqual([]);
    await row("receipt.html").click();
    const lines = panel.getByRole("group", { name: "Lines of receipt.html" });
    await expect.element(lines.getByText(/is on its way/)).toBeVisible();
    await expect.element(lines.getByText(/See you/)).not.toBeInTheDocument();
    await panel.getByRole("button", { name: "1 more place in this file" }).click();
    await expect.element(lines.getByText(/See you/)).toBeVisible();
    expect(server.asked).toHaveLength(1);
  });

  it("lists a file for each answer that changed it", async () => {
    const [first] = turns;
    using _server = await answersChange("twice", [first!, first!]);
    await using _screen = await show("twice");
    await open("2 files changed").first().click();
    await expect.element(panel.getByText("2 files", { exact: true })).toBeVisible();
    expect(names()).toEqual(["receipt.html", "receipt.txt", "receipt.html", "receipt.txt"]);
  });

  it("closes with Escape and gives the keyboard back", async () => {
    using _server = await answersChange("closes", turns);
    await using _screen = await show("closes");
    await open("1 file changed").click();
    await expect.element(panel).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(panel).not.toBeInTheDocument();
    await expect.element(open("1 file changed")).toHaveFocus();
  });

  it("stands there alone: what waits for the person takes its place", async () => {
    using _server = await answersChange("alone", turns);
    await using _screen = await show("alone");
    await open("1 file changed").click();
    await expect.element(panel).toBeVisible();
    await open(/^Needs you/).click();
    await expect.element(panel).not.toBeInTheDocument();
    await expect.element(page.getByText("Nothing is waiting.")).toBeVisible();
    await open("1 file changed").click();
    await expect.element(page.getByText("Nothing is waiting.")).not.toBeInTheDocument();
    await expect.element(panel).toBeVisible();
  });

  it("does not move what is read when another answer comes", async () => {
    using server = await answersChange("goes-on", turns.slice(0, 1));
    await using _screen = await show("goes-on");
    await open("2 files changed").click();
    await row("receipt.txt").click();
    await expect.element(panel.getByRole("group")).toBeVisible();
    await server.tell(turns);
    await expect.element(row("receipt.test.ts")).toBeInTheDocument();
    expect(names()).toEqual(["receipt.html", "receipt.txt", "receipt.test.ts"]);
    await expect.element(row("receipt.txt")).toHaveFocus();
    await aMoment();
    expect(server.asked).toHaveLength(1);
    await expect.element(panel.getByText(/^New files came last/)).not.toBeInTheDocument();
  });

  it("goes to the files of the answer that was pressed, and stays there", async () => {
    const paths = Array.from({ length: 40 }, (_, index) => `a/file-${index}.ts`);
    const patches = Object.fromEntries(
      paths.map((path) => [path, patchOf(path, "@@ -1 +0,0 @@\n-a\n")]),
    );
    const answers = [{ patches }, turns[0]!];
    using server = await answersChange("long", answers);
    await using _screen = await show("long");
    await open("2 files changed").click();
    await expect.element(row("receipt.html")).toHaveFocus();
    await expect.element(row("receipt.html")).toBeInViewport({ ratio: 1 });
    await expect.element(row("receipt.txt")).toBeInViewport({ ratio: 1 });
    const top = () => row("receipt.html").element().getBoundingClientRect().top;
    const before = top();
    await server.tell([...answers, turns[1]!]);
    await expect.element(row("receipt.test.ts")).toBeInTheDocument();
    await aMoment();
    expect(top()).toBe(before);
    await open("40 files changed").click();
    await expect.element(row("file-0.ts")).toHaveFocus();
    await expect.element(row("file-0.ts")).toBeInViewport({ ratio: 1 });
  });

  it("opens a file of the project folder at the changed line, only on a click", async () => {
    using programs = opensFiles();
    using _server = await answersChange("opens", turns);
    await using _screen = await show("opens");
    await open("2 files changed").click();
    await row("receipt.html").click();
    const inEditor = panel.getByRole("button", { name: "Open at line 8 in VS Code: receipt.html" });
    await expect.element(inEditor).toBeVisible();
    expect(programs.opened).toEqual([]);
    await inEditor.click();
    const where = { kind: "project", projectId: PROJECT_ID };
    await expect
      .poll(() => programs.opened)
      .toEqual([{ where, path: "emails/receipt.html", line: 8, editor: "vscode" }]);
  });

  it("says what it leaves out", async () => {
    using _server = await answersChange("many", [{ ...turns[0]!, count: 700 }]);
    await using _screen = await show("many", 1);
    await open("700 files changed").click();
    await expect
      .element(panel.getByText(/698 more files changed and cannot be listed here\./))
      .toBeInTheDocument();
  });
});
