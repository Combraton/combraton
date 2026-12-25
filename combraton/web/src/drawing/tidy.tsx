import { Button } from "../parts/button.tsx";

/** Puts every moved card back into its row. It stands beside the zoom buttons. */
export function Tidy({ onTidy }: { readonly onTidy: () => void }) {
  return (
    <div className="rounded-[10px] border bg-card p-[3px] shadow-card">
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
