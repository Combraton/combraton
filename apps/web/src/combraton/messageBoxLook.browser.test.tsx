// `look.css` finds upstream's message box by the names of its parts. This says so when they change.
import "../index.css";

import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { composerMainSurfaceClassName, ComposerSurface } from "../components/chat/ComposerSurface";
import { workflowBoxClass } from "./workflowBox";

const field = () => page.getByRole("textbox", { name: "Message" });
const host = () => field().element().closest("[data-slot=composer-host]")!;
const edge = () => getComputedStyle(host(), "::after").borderBottomColor;
const shadow = (of: Element = host()) => getComputedStyle(of).boxShadow;
const mainColour = () => getComputedStyle(page.getByText("The main colour").element()).color;

const mainSurface = () => field().element().closest("[data-chat-composer-main-surface]")!;

interface Look {
  readonly isWorkflow?: boolean;
  readonly hasBanner?: boolean;
}

const Box = ({ isWorkflow = false, hasBanner = false }: Look) => (
  <>
    <p style={{ color: "var(--primary)" }}>The main colour</p>
    <div>
      <p style={{ outline: "1px solid var(--box-edge, transparent)" }}>Our panel</p>
      <div className={workflowBoxClass(isWorkflow)}>
        <ComposerSurface.Shell>
          <ComposerSurface.Host>
            {hasBanner ? <p data-composer-banner-surface="attached">A banner</p> : null}
            <div data-chat-composer-main-surface="true" className={composerMainSurfaceClassName()}>
              <input aria-label="Message" />
            </div>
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

it("has its shadow below a banner, which is narrower, and none around both", async () => {
  await using _screen = await render(<Box hasBanner />);
  expect(shadow()).toBe("none");
  expect(shadow(mainSurface())).not.toBe("none");
});

it("lies flat beside a drawing", async () => {
  await using screen = await render(
    <div data-chat-beside="">
      <Box />
    </div>,
  );
  expect(shadow()).toBe("none");
  await screen.rerender(
    <div data-chat-beside="">
      <Box hasBanner />
    </div>,
  );
  expect(shadow()).toBe("none");
  expect(shadow(mainSurface())).toBe("none");
});
