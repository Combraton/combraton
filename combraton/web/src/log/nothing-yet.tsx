import { Button } from "../parts/button.tsx";

/** The chat of a draft, in which no agent has said anything: what was asked, and the way to the drawing. */
export function NothingYet({
  goal,
  onDrawing,
}: {
  readonly goal: string;
  readonly onDrawing: () => void;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both px-4 pt-7.5 pb-8">
      <div className="mx-auto flex max-w-180 flex-col gap-10.5">
        <p className="max-w-156 self-end rounded-[14px] rounded-br-sm bg-muted px-3.5 py-2.5 text-[0.9375rem] leading-[1.45] whitespace-pre-wrap wrap-anywhere">
          {goal}
        </p>
        <div className="flex flex-col items-center gap-2 text-center text-[0.9375rem]">
          <h2 className="font-bold">Nothing has run yet</h2>
          <p className="text-soft">
            The drawing is the plan. Look at it, change it, then press Run.
          </p>
          <Button size="small" onClick={onDrawing}>
            Open the drawing
          </Button>
        </div>
      </div>
    </div>
  );
}
