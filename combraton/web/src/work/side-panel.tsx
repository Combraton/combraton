import { XIcon } from "lucide-react";
import { type ReactNode, use } from "react";

import { SheetContext, SheetLine } from "../frame/step-sheet.tsx";
import { useHost } from "../host.ts";
import { Button } from "../parts/index.ts";

/**
 * The room that a narrow panel takes from what it stands beside, for a page whose own box is not to
 * become a container. It is there from the width on at which the panel no longer lies over the page.
 */
export const NarrowPanelRoom = ({ growsWide = false }: Pick<PanelProps, "growsWide">) => (
  <>
    <div
      aria-hidden
      className="order-last w-[clamp(0px,calc((100%-var(--container-beside)+0.1px)*9999),27.5rem)] shrink-0"
    />
    {growsWide ? (
      <div
        aria-hidden
        className="order-last w-[clamp(0px,calc((100%-var(--container-beside-wide)+0.1px)*9999),7.5rem)] shrink-0"
      />
    ) : null}
  </>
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

const place =
  "absolute inset-y-0 right-0 z-20 flex w-full max-w-full min-w-0 flex-col border-l [container:panel/size] @max-beside:shadow-xl @min-beside:relative @min-beside:shrink-0";

/** Where a panel stands and how wide it is, which every panel beside a drawing shares. */
export const panelPlace = `${place} @min-[640px]:w-130 @min-beside:w-125 @min-beside-wide:w-140`;
const narrowPlace = `${place} @min-[640px]:w-110`;

// Without room for the head and a part below it, both scroll, and only the way back stays.
const smallScrolls =
  "flex min-h-0 flex-1 flex-col [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:block [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:overflow-auto";
const boxes = {
  plain: `${smallScrolls} [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:mt-11 [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:border-t`,
  sheet: `${smallScrolls} relative overflow-clip mx-2.5 rounded-t-[14px] border border-b-0 border-input bg-card shadow-card [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:mx-0`,
};

interface PanelProps {
  /** The sign of who does the step. */
  readonly mark?: ReactNode;
  readonly title: string;
  /** The quiet line under the title, and what else belongs to the head. */
  readonly about?: ReactNode;
  readonly actions?: ReactNode;
  readonly onClose: () => void;
  /** For a list that is read beside something else. */
  readonly isNarrow?: boolean;
  /** For a narrow one that takes more on a wide page, because it shows lines of files. */
  readonly growsWide?: boolean;
  readonly children: ReactNode;
}

/**
 * The panel on the right of a drawing. It stands beside the drawing while the page has room for both,
 * lies over it on a narrow page, and takes all of a phone. A step of a drawing is a sheet in it, with
 * the way back over it.
 */
export function SidePanel(props: PanelProps) {
  const { mark, title, about, actions, onClose, isNarrow = false, growsWide, children } = props;
  const { PanelRoom } = useHost();
  const sheet = use(SheetContext);
  return (
    <aside
      aria-label={title}
      className={`${isNarrow ? narrowPlace : panelPlace} ${growsWide ? "@min-beside-wide:w-140" : ""} ${sheet ? "bg-secondary" : "bg-card"}`}
    >
      {isNarrow ? null : <PanelRoom isNarrow={false} />}
      {sheet ? <SheetLine {...sheet} /> : null}
      <div className={sheet ? boxes.sheet : boxes.plain}>
        <header className="flex shrink-0 items-start gap-2.5 py-3 ps-4 pe-3.5 [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:flex-col">
          {mark ? (
            <span
              className={`mt-0.5 flex shrink-0 ${sheet ? "" : "[@container_panel_(max-width:21rem)_or_(max-height:24rem)]:absolute [@container_panel_(max-width:21rem)_or_(max-height:24rem)]:top-2.5"}`}
            >
              {mark}
            </span>
          ) : null}
          <div className="flex max-w-full min-w-0 flex-1 flex-col gap-0.5 text-[0.8125rem] leading-5 text-muted-foreground">
            <h2
              tabIndex={-1}
              className="rounded-sm text-[1.0625rem] leading-6 font-bold tracking-tight wrap-anywhere text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {title}
            </h2>
            {about}
          </div>
          <div className="flex shrink-0 items-center gap-1.5 empty:hidden">
            {actions}
            {sheet ? null : <Close onClose={onClose} />}
          </div>
        </header>
        {children}
      </div>
    </aside>
  );
}
