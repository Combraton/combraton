/** A time that has passed, in words: "for 40 seconds". */
export function howLong(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const [count, word] = seconds < 60 ? [seconds, "second"] : [Math.floor(seconds / 60), "minute"];
  return `for ${count} ${word}${count === 1 ? "" : "s"}`;
}
