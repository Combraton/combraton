import type { ComponentProps } from "react";

import { SidebarMenuButton } from "../components/ui/sidebar";

/**
 * The button at the bottom of the sidebar that opens the list of projects: all of them, or a choice.
 * Its words say what the sidebar shows now.
 */
export function AllProjectsButton({
  label,
  children,
  ...rest
}: { readonly label: string } & ComponentProps<typeof SidebarMenuButton>) {
  return (
    <div data-all-projects="" className="border-t px-2.5 pt-2 pb-1">
      {/* A button that opens a list of choices does not take its name from the words in it. */}
      <SidebarMenuButton
        type="button"
        aria-label={label}
        {...rest}
        className="relative h-auto min-h-8"
      >
        {children}
        {/* The button keeps its own last words on one line. With large letters they need two. */}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-semibold whitespace-normal text-sidebar-foreground">
            {label}
          </span>
        </span>
      </SidebarMenuButton>
    </div>
  );
}
