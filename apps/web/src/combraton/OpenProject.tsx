// What stands in the middle of the app before there is a project.
import type { EnvironmentId } from "@combraton-base/contracts";
import { type ComponentProps, lazy, Suspense } from "react";

import { useReadyAgents } from "./agents";

const Page = lazy(() =>
  import("@combraton/web/open-project").then((module) => ({ default: module.OpenProject })),
);

/** The page "Open a project", with the agents that are ready on the person's own server. */
export function OpenProject({
  environmentId,
  ...buttons
}: { readonly environmentId: EnvironmentId | null } & Omit<ComponentProps<typeof Page>, "agents">) {
  const agents = useReadyAgents(environmentId).map(({ agent }) => agent);
  return (
    <Suspense fallback={null}>
      <Page agents={agents} {...buttons} />
    </Suspense>
  );
}
