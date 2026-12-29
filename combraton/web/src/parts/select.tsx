import { ChevronDownIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { fieldLook } from "./field.tsx";

/**
 * A list to choose from, with the same small arrow as the list of models and not the browser's own.
 * What is chosen ends before the arrow.
 */
export const Select = ({ className = fieldLook, ...props }: ComponentProps<"select">) => (
  <span className="relative grid min-w-0">
    <select {...props} className={`${className} appearance-none truncate pe-7.5`} />
    <ChevronDownIcon
      aria-hidden
      className="pointer-events-none absolute inset-y-0 end-2.5 my-auto size-3.5 text-muted-foreground"
    />
  </span>
);
