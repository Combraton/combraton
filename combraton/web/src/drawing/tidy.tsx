import { Button } from "../parts/button.tsx";

/** Puts every moved card back into its row. It stands beside the zoom buttons. */
export function Tidy({
  bottom,
  onTidy,
}: {
  /** How far from the lower edge, as the zoom buttons. */
  readonly bottom: number;
  readonly onTidy: () => void;
}) {
  return (
    <div
      style={{ bottom }}
      className="absolute right-[calc(3.125rem+18px)] z-10 rounded-[10px] border bg-card p-[3px] shadow-card"
    >
      <Button
        look="quiet"
        size="zoom"
        title="Put the cards you moved back in their rows"
        onClick={onTidy}
      >
        Tidy
      </Button>
    </div>
  );
}
