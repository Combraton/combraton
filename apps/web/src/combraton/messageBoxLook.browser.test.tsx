// `look.css` finds upstream's message box by the names of its parts. This says so when they change.
import "../index.css";

import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { ComposerSurface } from "../components/chat/ComposerSurface";
import { workflowBoxClass } from "./workflowBox";

const field = () => page.getByRole("textbox", { name: "Message" });
const host = () => field().element().closest("[data-slot=composer-host]")!;
const edge = () => getComputedStyle(host(), "::after").borderBottomColor;
const shadow = () => getComputedStyle(host()).boxShadow;
const mainColour = () => getComputedStyle(page.getByText("The main colour").element()).color;

const Box = ({ isWorkflow = false }: { readonly isWorkflow?: boolean }) => (
  <>
    <p style={{ color: "var(--primary)" }}>The main colour</p>
    <div>
      <p style={{ outline: "1px solid var(--box-edge, transparent)" }}>Our panel</p>
      <div className={workflowBoxClass(isWorkflow)}>
        <ComposerSurface.Shell>
          <ComposerSurface.Host>
            <input aria-label="Message" />
          </ComposerSurface.Host>
        </ComposerSurface.Shell>
      </div>
    </div>
  </>
);

it("stands out from the page, and its edge shows that the person writes", async () => {
  await using _screen = await render(<Box />);
  expect(shadow()).not.toBe("none");
  expect(edge()).not.toBe(mainColour());
  await field().click();
  expect(edge()).toBe(mainColour());
});

it("has one edge with our panel above it", async () => {
  await using _screen = await render(<Box isWorkflow />);
  const panel = page.getByText("Our panel").element();
  const panelEdge = () => getComputedStyle(panel).outlineColor;
  expect(panelEdge()).toBe(edge());
  await field().click();
  expect(edge()).toBe(mainColour());
  expect(panelEdge()).toBe(mainColour());
  // The line between the two stays quiet.
  expect(getComputedStyle(host(), "::after").borderTopColor).not.toBe(mainColour());
});

it("lies flat beside a drawing", async () => {
  await using _screen = await render(
    <div data-chat-beside="">
      <Box />
    </div>,
  );
  expect(shadow()).toBe("none");
});
