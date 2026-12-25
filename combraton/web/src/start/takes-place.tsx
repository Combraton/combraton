import { Button } from "../parts/button.tsx";

/** Says which draft the new drawing replaces, and that it is not lost. */
export function TakesPlace({
  title,
  onCancel,
}: {
  readonly title: string;
  /** Back to the old draft, which then stays as it is. */
  readonly onCancel: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-muted px-3 py-1.5 text-[0.8125rem]">
      <p className="min-w-0 flex-[1_1_14rem] wrap-anywhere">
        <b className="font-semibold">This takes the place of “{title}”.</b>{" "}
        <span className="text-muted-foreground">
          That one goes to the archive when the new drawing is there.
        </span>
      </p>
      <Button size="small" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
