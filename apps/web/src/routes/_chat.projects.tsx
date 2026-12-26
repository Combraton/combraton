import { createFileRoute } from "@tanstack/react-router";

import { ProjectsRoutePage } from "../combraton/pages";

export const Route = createFileRoute("/_chat/projects")({ component: ProjectsRoutePage });
