import { createFileRoute } from "@tanstack/react-router";

import { WorkRoutePage } from "../combraton/pages";
import { placeOf, readSearch } from "../combraton/workAddress";

function WorkRoute() {
  const { environmentId, workId } = Route.useParams();
  return (
    <WorkRoutePage
      environmentId={environmentId}
      workId={workId}
      place={placeOf({ ...Route.useSearch() })}
    />
  );
}

export const Route = createFileRoute("/_chat/work/$environmentId/$workId")({
  validateSearch: readSearch,
  component: WorkRoute,
});
