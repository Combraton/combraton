// oxlint-disable effecttsgo/global-date -- Screen code with no Effect runtime.

/** The day of a moment, where the person is, for a comparison. */
export const dayOf = (at: string): string => new Date(at).toLocaleDateString("en-CA");

/** Stands between two lines of the log where a new day begins. */
export function DayLine({ at }: { readonly at: string }) {
  const day = new Date(at).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return (
    <p className="pt-2 pb-0.5 text-xs text-muted-foreground">
      <time dateTime={dayOf(at)}>{day}</time>
    </p>
  );
}
