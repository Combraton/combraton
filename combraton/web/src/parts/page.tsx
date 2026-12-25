import type { ReactNode } from "react";

import { groundDots } from "../drawing/stage.tsx";
import { breakButtons } from "./button.tsx";
import { keepKeyboard } from "./keep-keyboard.ts";

/** The dotted ground of a page. It scrolls, and its dots scroll with what stands on it. */
export function PageGround({ children }: { readonly children: ReactNode }) {
  return (
    <main className="@container/page min-h-0 flex-1 overflow-auto bg-ground">
      <div className={`flex min-h-full flex-col ${groundDots}`}>{children}</div>
    </main>
  );
}

/** The column in the middle of the ground. The keyboard stays in it when a pressed button goes away. */
export function PageColumn({
  narrow = false,
  children,
}: {
  /** For a page that is read like a sheet of paper. */
  readonly narrow?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div
      ref={keepKeyboard}
      tabIndex={-1}
      className={`mx-auto flex w-full flex-col gap-4.5 px-4 pt-6.5 pb-15 outline-none @2xl/page:px-6 ${narrow ? "max-w-190" : "max-w-245"}`}
    >
      {children}
    </div>
  );
}

/** The large title of a page, one quiet sentence below it, and its buttons at the right. */
export function PageTop({
  title,
  sentence,
  children,
}: {
  readonly title: string;
  readonly sentence?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0 max-w-full flex-[1_1_20rem]">
        <h2 className="text-[1.5625rem] leading-tight font-bold tracking-[-0.025em]">{title}</h2>
        {sentence ? <p className="mt-1 text-sm text-muted-foreground">{sentence}</p> : null}
      </div>
      {children ? (
        <div className={`flex max-w-full flex-wrap items-center gap-2 ${breakButtons}`}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

// What the keyboard reaches is scrolled to above the buttons, never behind them. Buttons that would
// take a good part of the page, with large letters on a phone, go with the page instead.
function keepClear(bar: HTMLElement | null) {
  const page = bar?.closest("main");
  if (!bar || !page) return undefined;
  const look = () => {
    const stays = bar.offsetHeight < page.clientHeight / 3;
    bar.style.position = stays ? "" : "static";
    page.style.scrollPaddingBottom = stays ? `${bar.offsetHeight + 4}px` : "";
  };
  const sizes = new ResizeObserver(look);
  sizes.observe(bar);
  sizes.observe(page);
  return () => {
    sizes.disconnect();
    page.style.scrollPaddingBottom = "";
  };
}

/** The buttons at the end of a page. They stay in sight at the lower edge while the page scrolls. */
export function PageButtons({ children }: { readonly children: ReactNode }) {
  return (
    <div
      ref={keepClear}
      className={`sticky bottom-0 z-10 flex flex-wrap items-start gap-2 border-t bg-ground py-3 ${breakButtons}`}
    >
      {children}
    </div>
  );
}

/** A white card on the ground. */
export const pageCard = "rounded-2xl border bg-card p-4 text-card-foreground shadow-card";
