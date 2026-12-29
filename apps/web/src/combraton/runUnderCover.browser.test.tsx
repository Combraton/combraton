// While anything lies over a command nobody reads it: a window of the app, its search, a menu, or what
// this page knows nothing of. A command that was changed behind it is to be read after it is gone.
import { type ReactNode, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { describe, expect, it } from "vite-plus/test";

import { Command, CommandDialog, CommandDialogPopup, CommandInput } from "~/components/ui/command";
import { Dialog, DialogPopup, DialogTitle } from "~/components/ui/dialog";
import { Menu, MenuItem, MenuPopup } from "~/components/ui/menu";
import { fakeTimers } from "../../test/render";
import {
  aSecond,
  asked,
  draftWith,
  goesBy,
  inPlan,
  isInSight,
  long,
  press,
  run,
} from "./oneCommand";

type Cover = (props: { readonly isOpen: boolean }) => ReactNode;

// Something fixed on the page, narrower than the command and with its place in the middle of it.
function Notice({ isOpen, isBeside = false }: { isOpen: boolean; isBeside?: boolean }) {
  const box = isOpen ? inPlan()?.getBoundingClientRect() : undefined;
  if (!box) return null;
  const left = isBeside ? 20 : (box.left + box.right) / 2;
  const style = { left, top: box.top, width: 40, height: box.height };
  return createPortal(
    <div data-over className="fixed z-50 bg-card" style={style} />,
    document.body,
  );
}

const covers: Readonly<Record<string, Cover>> = {
  "a window of the app": ({ isOpen }) => (
    <Dialog open={isOpen}>
      <DialogPopup data-over>
        <DialogTitle>Something else</DialogTitle>
      </DialogPopup>
    </Dialog>
  ),
  "the search of the app": ({ isOpen }) => (
    <CommandDialog open={isOpen}>
      <CommandDialogPopup data-over>
        <Command>
          <CommandInput placeholder="Search" />
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  ),
  "a menu": ({ isOpen }) => (
    <Menu open={isOpen} modal={false}>
      <MenuPopup data-over anchor={inPlan} sideOffset={-50}>
        <MenuItem>Copy</MenuItem>
      </MenuPopup>
    </Menu>
  ),
  "something unknown": ({ isOpen }) => <Notice isOpen={isOpen} />,
};

/** Whether something is open, for a test to say. */
function openState() {
  let isOpen = false;
  const listeners = new Set<() => void>();
  return {
    now: () => isOpen,
    listen: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next: boolean) => {
      isOpen = next;
      for (const listener of listeners) listener();
    },
  };
}

type Opened = { readonly Cover: Cover; readonly state: ReturnType<typeof openState> };
const Around = ({ Cover, state }: Opened) => (
  <Cover isOpen={useSyncExternalStore(state.listen, state.now)} />
);

/** The draft with `Cover` on its page, and a way to open and to close that. */
function underCover(Cover: Cover) {
  const state = openState();
  const around = (page: ReactNode) => (
    <>
      {page}
      <Around Cover={Cover} state={state} />
    </>
  );
  const isThere = () => {
    // Its way in and out takes a moment, far less than it takes to read.
    goesBy(16);
    // A menu is in the corner at first, and not to be seen until it has found its place.
    return (document.querySelector("[data-over]")?.getBoundingClientRect().top ?? 0) > 0;
  };
  const opens = async (isOpen: boolean) => {
    state.set(isOpen);
    await expect.poll(isThere).toBe(isOpen);
  };
  return { ...draftWith(long, { around }), opens };
}

const other = long.replace("npm test", "rm -rf reports");

describe("a command that was changed under", () => {
  it.each(Object.keys(covers))("%s is to be read once that is gone", async (which) => {
    using _time = fakeTimers();
    const { began, says, show, opens } = underCover(covers[which]!);
    await using _screen = await show();
    await press.button();
    await expect.poll(isInSight).toBe(true);
    aSecond();
    await expect.element(run).toHaveAttribute("data-starts", "true");
    await opens(true);
    says(other);
    await expect.poll(() => inPlan()?.textContent).toBe(other);
    // Behind a window the page is hidden from a screen reader, and so from a search by role.
    const starts = () => document.querySelector<HTMLElement>("button[data-starts]")?.dataset.starts;
    for (const _look of [1, 2, 3]) {
      aSecond();
      await expect.poll(starts).toBe("false");
    }
    await opens(false);
    await press.button();
    await expect.element(asked).toBeVisible();
    expect(began).toHaveLength(0);
    aSecond();
    await press.button();
    await expect.poll(() => began.length).toBe(1);
  });

  it("nothing is read as ever, also with something beside it", async () => {
    using _time = fakeTimers();
    const { began, show, opens } = underCover((props) => <Notice {...props} isBeside />);
    await using _screen = await show();
    await press.button();
    await expect.poll(isInSight).toBe(true);
    await opens(true);
    aSecond();
    await press.button();
    await expect.poll(() => began.length).toBe(1);
  });
});

describe("a command that is being read", () => {
  it("begins anew when something was over it for a moment", async () => {
    using _time = fakeTimers();
    const { began, show, opens } = underCover(covers["something unknown"]!);
    await using _screen = await show();
    await press.button();
    await expect.poll(isInSight).toBe(true);
    goesBy(700);
    await opens(true);
    goesBy(200);
    await opens(false);
    goesBy(500);
    await press.button();
    await expect.element(asked).toBeVisible();
    expect(began).toHaveLength(0);
    aSecond();
    await press.button();
    await expect.poll(() => began.length).toBe(1);
  });
});
