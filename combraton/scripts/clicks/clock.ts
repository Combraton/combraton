// oxlint-disable effecttsgo/global-date -- Plain helpers of the click tests, with no Effect runtime.
// Moments for a journey, and how a server begins at one of them.

/** The next weekday at nine by the clock of this computer, and a few seconds. */
export function nextMorning(): Date {
  const day = new Date();
  day.setHours(9, 0, 5, 0);
  while (day.getTime() <= Date.now() || day.getDay() % 6 === 0) day.setDate(day.getDate() + 1);
  return day;
}

/**
 * What a server gets whose clock shows this moment, and goes on from there. Node.js loads `later.ts`
 * before the app. Its address has no space, whatever the folder is called.
 */
export const clockAt = (at: Date): NodeJS.ProcessEnv => ({
  NODE_OPTIONS: `--import=${new URL("./later.ts", import.meta.url).href}`,
  CLICKS_CLOCK_AHEAD: String(at.getTime() - Date.now()),
});
