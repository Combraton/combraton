import { createFileRoute } from "@tanstack/react-router";

import { SchedulesRoutePage } from "../combraton/pages";

export const Route = createFileRoute("/_chat/schedules")({ component: SchedulesRoutePage });
