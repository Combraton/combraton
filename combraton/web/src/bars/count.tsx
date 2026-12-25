/** How many things wait for the person, beside a word in the top line. Quiet while there are none. */
export function Count({ value }: { readonly value: number }) {
  return (
    <span
      className={`inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.25 text-xs font-bold tabular-nums ${value > 0 ? "bg-warning text-[#1d1400]" : "bg-muted text-muted-foreground"}`}
    >
      {value}
    </span>
  );
}
