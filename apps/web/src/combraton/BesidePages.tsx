// What of ours stands beside every page of the app, inside its sidebar.
import { lazy, Suspense } from "react";

import { SidebarKeeper } from "./SidebarKeeper";
import { useTemplateInUse } from "./templateInUse";

const UseTemplate = lazy(() => import("./UseTemplate"));
const close = () => useTemplateInUse.setState({ chosen: null });

/** Keeps the sidebar as our pages need it, and asks about a template that was found by searching. */
export function BesidePages({ windowWidth }: { readonly windowWidth: number }) {
  const { chosen } = useTemplateInUse();
  return (
    <>
      <SidebarKeeper windowWidth={windowWidth} />
      {chosen === null ? null : (
        <Suspense fallback={null}>
          <UseTemplate {...chosen} onClose={close} />
        </Suspense>
      )}
    </>
  );
}
