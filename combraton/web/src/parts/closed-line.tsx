import { ChevronRightIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

const line = "flex items-start gap-3 py-2.5 text-sm leading-5";
const name = "w-24 shrink-0 text-[0.8125rem] text-muted-foreground";
const isSet = "min-w-0 flex-1 text-[0.8125rem] font-medium wrap-anywhere";

/** A line of a list that says what is set and opens nothing. */
export const PlainLine = ({ label, says }: { readonly label: string; readonly says: string }) => (
  <p className={`${line} border-t pe-7`}>
    <span className={name}>{label}</span>
    <span className={isSet}>{says}</span>
  </p>
);

/**
 * What is set, in one line that opens the fields for it. It opens by itself when `mustOpen` becomes
 * true, and never closes by itself: the person may be typing in it.
 */
export function ClosedLine({
  label,
  says,
  mustOpen = false,
  children,
}: {
  readonly label: string;
  readonly says: string;
  /** Something in it is wrong or missing. */
  readonly mustOpen?: boolean;
  readonly children: ReactNode;
}) {
  const [wasWrong, setWasWrong] = useState(mustOpen);
  if (mustOpen && !wasWrong) setWasWrong(true);
  return (
    <details open={wasWrong} className="group/line border-t">
      <summary
        className={`${line} cursor-pointer list-none rounded-sm outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden`}
      >
        <span className={name}>{label}</span>
        <span className={`${isSet} line-clamp-2`}>{says}</span>
        <ChevronRightIcon
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-muted-foreground group-open/line:rotate-90"
        />
      </summary>
      <div className="flex flex-col gap-3 pt-0.5 pb-4">{children}</div>
    </details>
  );
}
