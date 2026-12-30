import { plainDrawing } from "@combraton/web";
import { SchedulesPage } from "@combraton/web/schedules-page";
import { useNavigate } from "@tanstack/react-router";

import { useAllSchedules } from "./allSchedules";
import { usePlacedRows } from "./allWork";
import { workKey } from "./projectRows";
import { searchOf } from "./workAddress";

/** All schedules on every computer. */
export function AllSchedulesPage() {
  const navigate = useNavigate();
  const placed = usePlacedRows();
  return (
    <SchedulesPage
      {...useAllSchedules()}
      onOpen={(key, place) => {
        const found = placed.find((one) => workKey(one) === key);
        if (found === undefined) return;
        void navigate({
          to: "/work/$environmentId/$workId",
          params: { environmentId: found.environmentId, workId: found.row.workId },
          search: searchOf({ ...plainDrawing, ...place }),
        });
      }}
      onTasks={() => void navigate({ to: "/settings/scheduled-tasks" })}
    />
  );
}
