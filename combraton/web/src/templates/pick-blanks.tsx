import { type ProposedBlank, showCommand } from "@combraton/drawing";

/**
 * What is fixed in a drawing and could be different the next time, each with a tick. Nothing is
 * ticked at first, because only the person knows what will differ.
 */
export function PickBlanks({
  proposed,
  picked,
  onChange,
}: {
  readonly proposed: readonly ProposedBlank[];
  /** The texts that are ticked. */
  readonly picked: ReadonlySet<string>;
  readonly onChange: (picked: ReadonlySet<string>) => void;
}) {
  if (proposed.length === 0) return null;
  const toggle = (text: string) => {
    const next = new Set(picked);
    if (!next.delete(text)) next.add(text);
    onChange(next);
  };
  return (
    <fieldset className="flex flex-col gap-2 text-sm">
      <legend className="mb-1 font-medium">What is different each time?</legend>
      <p className="text-muted-foreground">
        The template asks for what you tick. All else stays as it is.
      </p>
      {proposed.map(({ text, blank }) => (
        <label key={blank.id} className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-1 accent-primary"
            checked={picked.has(text)}
            onChange={() => toggle(text)}
          />
          <span className="flex min-w-0 flex-col">
            <span className="font-mono text-xs leading-5 wrap-anywhere whitespace-pre-wrap">
              {showCommand(text)}
            </span>
            <span className="text-muted-foreground wrap-anywhere">It asks: {blank.ask}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
