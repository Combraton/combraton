import { createFileRoute } from "@tanstack/react-router";

import { WorkRoutePage } from "../combraton/pages";

const pages = ["steps", "needsYou", "compare", "receipt"] as const;
const textOf = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

interface WorkSearch {
  readonly page?: (typeof pages)[number] | undefined;
  readonly run?: string | undefined;
  readonly step?: string | undefined;
}

function WorkRoute() {
  const { environmentId, workId } = Route.useParams();
  const { page = "drawing", run = null, step = null } = Route.useSearch();
  return (
    <WorkRoutePage
      environmentId={environmentId}
      workId={workId}
      place={{ page, runId: run, stepId: step }}
    />
  );
}

export const Route = createFileRoute("/_chat/work/$environmentId/$workId")({
  validateSearch: (raw: Record<string, unknown>): WorkSearch => ({
    page: pages.find((page) => page === raw.page),
    run: textOf(raw.run),
    step: textOf(raw.step),
  }),
  component: WorkRoute,
});
