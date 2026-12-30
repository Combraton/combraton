// oxlint-disable effecttsgo/global-date -- It puts the clock of a program forward, before the program begins.
// Loaded into the server of a journey before the app itself, so that a due time is there without
// waiting for it. The app knows nothing of this, and has no setting for it.
const ahead = Number(process.env.CLICKS_CLOCK_AHEAD);
const RealDate = Date;

class LaterDate extends RealDate {
  constructor(...given: readonly unknown[]) {
    super(...((given.length === 0 ? [LaterDate.now()] : given) as [number]));
  }
  static override now = () => RealDate.now() + ahead;
}

globalThis.Date = LaterDate as DateConstructor;
