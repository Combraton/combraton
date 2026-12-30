import { useLocation, useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import type { ComponentProps } from "react";

import { SidebarMenuButton, useSidebarMobile } from "../components/ui/sidebar";
import { nameTip } from "./NameTip";
import { SchedulesButton } from "./SchedulesButton";

/** The way to the page of all projects, in the words of the design. */
function ToAllProjects() {
  const gt = useGT();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const isHere = useLocation({ select: ({ pathname }) => pathname === "/projects" });
  return (
    <SidebarMenuButton
      type="button"
      aria-current={isHere ? "page" : undefined}
      isActive={isHere}
      className="h-auto min-h-8 w-auto shrink-0"
      onClick={() => {
        // On a phone the sidebar lies over the page that this opens.
        if (isMobile) setOpenMobile(false);
        void navigate({ to: "/projects" });
      }}
    >
      <span className="font-semibold whitespace-normal text-sidebar-foreground">
        {gt`All projects`}
      </span>
    </SidebarMenuButton>
  );
}

/**
 * The end of the sidebar: the way to the schedules, below it that to the page of all projects, and at its end the button that
 * opens the list of choices. Once the sidebar shows only some of the projects, that button says which.
 */
export function AllProjectsButton({
  label,
  chosen,
  children,
  ...rest
}: {
  /** What the sidebar shows now, or `null` while it shows everything. */
  readonly label: string | null;
  /** The names of the chosen projects. Empty for all. */
  readonly chosen: string;
} & ComponentProps<typeof SidebarMenuButton>) {
  const gt = useGT();
  const says = label ?? gt`Projects`;
  return (
    <>
      <SchedulesButton />
      <div
        data-all-projects=""
        className="flex flex-wrap items-center justify-between gap-x-1 border-t px-2.5 pt-2 pb-1"
      >
        <ToAllProjects />
        {/* A button that opens a list of choices does not take its name from the words in it. */}
        {nameTip(
          says,
          <SidebarMenuButton
            type="button"
            aria-label={says}
            {...rest}
            className="relative ms-auto h-auto min-h-8 w-auto min-w-0"
          >
            {children}
            {chosen === "" ? null : (
              <span className="min-w-0 truncate text-sidebar-foreground">{chosen}</span>
            )}
          </SidebarMenuButton>,
        )}
      </div>
    </>
  );
}
