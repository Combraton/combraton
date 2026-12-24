/** Picks an earlier round of a step. `null` is the latest one, which is what a panel opens on. */
export function RoundPicker({
  rounds,
  chosen,
  onChoose,
}: {
  readonly rounds: number;
  readonly chosen: number | null;
  readonly onChoose: (round: number | null) => void;
}) {
  if (rounds < 2) return null;
  const earlier = Array.from({ length: rounds - 1 }, (_, at) => at + 1);
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      Round
      <select
        value={chosen ?? rounds}
        onChange={(event) => {
          const round = Number(event.target.value);
          onChoose(round === rounds ? null : round);
        }}
        className="cursor-pointer rounded-md border border-input bg-popover px-1.5 py-1 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {earlier.map((round) => (
          <option key={round} value={round}>
            {round}
          </option>
        ))}
        <option value={rounds}>{rounds}, the latest</option>
      </select>
    </label>
  );
}
