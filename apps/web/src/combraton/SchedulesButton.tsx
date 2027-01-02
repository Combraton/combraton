// The ways to the page of all schedules: from the sidebar, and from the app's own scheduled tasks.
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { ClockIcon } from "lucide-react";
import { useGT } from "gt-react";

import { SidebarMenuButton, useSidebarMobile } from "../components/ui/sidebar";
import { useScheduleCount } from "./allSchedules";

/** The line of the sidebar with how many schedules there are. Without any it is not there. */
export function SchedulesButton() {
  const gt = useGT();
  const navigate = useNavigate();
  const count = useScheduleCount();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const isHere = useLocation({ select: ({ pathname }) => pathname === "/schedules" });
  if (count === 0 && !isHere) return null;
  return (
    <SidebarMenuButton
      type="button"
      aria-current={isHere ? "page" : undefined}
      isActive={isHere}
      className="mx-2 mb-1 h-auto min-h-8 w-auto shrink-0"
      onClick={() => {
        // On a phone the sidebar lies over the page that this opens.
        if (isMobile) setOpenMobile(false);
        void navigate({ to: "/schedules" });
      }}
    >
      <ClockIcon aria-hidden />
      <span className="flex-1 font-semibold whitespace-normal text-sidebar-foreground">
        {gt`Schedules`}
      </span>
      <span className="text-xs font-semibold tabular-nums">{count}</span>
    </SidebarMenuButton>
  );
}

/** Over the app's scheduled tasks, for somebody who looks for a workflow there. */
export function ToSchedules() {
  const gt = useGT();
  return (
    <p className="px-4 text-sm">
      <Link to="/schedules" className="underline underline-offset-3">
        {gt`Workflows that start at a set time are under Schedules`}
      </Link>
    </p>
  );
}
