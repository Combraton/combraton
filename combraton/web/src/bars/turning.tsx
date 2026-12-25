/** A small ring that turns while an agent is at it. It stands still for who wants no motion. */
export const Turning = () => (
  <span
    aria-hidden
    className="mx-1 size-3 shrink-0 rounded-full border-2 border-line-strong border-t-info motion-safe:animate-spin"
  />
);
