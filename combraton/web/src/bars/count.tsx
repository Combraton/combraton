/**
 * How many things wait for the person, beside a word in the top line. Quiet while there are none, and
 * empty while nobody knows, which is `null`.
 */
export function Count({ value }: { readonly value: number | null }) {
  return (
    <span
      className={`inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.25 text-xs font-bold tabular-nums ${value !== null && value > 0 ? "bg-warning text-[#1d1400]" : "bg-muted text-muted-foreground"}`}
    >
      {value}
    </span>
  );
}
