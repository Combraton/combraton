import { XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/index.ts";

/**
 * The room that a narrow panel takes from what it stands beside, for a page whose own box is not to
 * become a container. It is there from the width on at which the panel no longer lies over the page.
 */
export const NarrowPanelRoom = () => (
  <div
    aria-hidden
    className="order-last w-[clamp(0px,calc((100%-var(--container-beside)+0.1px)*9999),27.5rem)] shrink-0"
  />
);

const Close = ({ onClose }: { readonly onClose: () => void }) => (
  <Button
    size="icon"
    className="size-8.5 [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:absolute [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:top-1.5 [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:right-2"
    aria-label="Close"
    onClick={onClose}
  >
    <XIcon aria-hidden />
  </Button>
);

/**
 * The panel on the right of a drawing. It stands beside the drawing while the page has room for both,
 * lies over it on a narrow page, and takes all of a phone. With large letters its head scrolls away.
 */
export function SidePanel({
  mark,
  title,
  about,
  actions,
  onClose,
  isNarrow = false,
  children,
}: {
  /** The sign of who does the step. */
  readonly mark?: ReactNode;
  readonly title: string;
  /** The quiet line under the title, and what else belongs to the head. */
  readonly about?: ReactNode;
  readonly actions?: ReactNode;
  readonly onClose: () => void;
  /** For a list that is read beside something else. */
  readonly isNarrow?: boolean;
  readonly children: ReactNode;
}) {
  const { PanelRoom } = useHost();
  return (
    <aside
      className={`absolute inset-y-0 right-0 z-10 flex w-full max-w-full min-w-0 flex-col border-l bg-card [container:panel/size] @max-beside:shadow-xl @min-beside:relative @min-beside:shrink-0 ${isNarrow ? "@min-[640px]:w-110" : "@min-[640px]:w-125 @min-beside-wide:w-140"}`}
    >
      {isNarrow ? null : <PanelRoom isNarrow={false} />}
      {/* Without room for the head and a part below it, both scroll, and only Close stays. */}
      <div className="flex min-h-0 flex-1 flex-col [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:mt-11 [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:block [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:overflow-auto [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:border-t">
        <header className="flex shrink-0 items-start gap-2.5 py-3 ps-4 pe-3.5 [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:flex-col">
          {mark ? (
            <span className="mt-0.5 flex shrink-0 [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:absolute [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:top-2.5">
              {mark}
            </span>
          ) : null}
          <div className="flex max-w-full min-w-0 flex-1 flex-col gap-0.5 text-[0.8125rem] leading-5 text-muted-foreground">
            <h2 className="text-[1.0625rem] leading-6 font-bold tracking-tight wrap-anywhere text-foreground">
              {title}
            </h2>
            {about}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {actions}
            <Close onClose={onClose} />
          </div>
        </header>
        {children}
      </div>
    </aside>
  );
}
