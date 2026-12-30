/**
 * The words of a command, for every place where somebody reads one. A browser also breaks a line after
 * a hyphen, and "-- --reporter=x" would then read as "-- --" and "reporter=x", which is another command.
 * Here a line ends at a space, and only a word that is longer than the whole line is cut inside.
 */
export function CommandText({
  children: command,
  lineHas = Number.POSITIVE_INFINITY,
  bold,
}: {
  readonly children: string;
  /** Where only some lines are shown: how many letters one has. Each line of a longer word counts. */
  readonly lineHas?: number;
  /** The places of the words that stand out. */
  readonly bold?: ReadonlySet<number> | undefined;
}) {
  return command.split(/(\s+)/).map((part, at) =>
    // Every second part is what stands between two words. It stays as it was typed.
    at % 2 === 1 || part === "" ? (
      part
    ) : (
      <span
        // oxlint-disable-next-line react/no-array-index-key -- the words of one command never move
        key={at}
        className={`${bold?.has(at / 2) ? "font-bold " : ""}${part.length > lineHas ? "break-all" : "inline-block max-w-full"}`}
      >
        {part}
      </span>
    ),
  );
}
