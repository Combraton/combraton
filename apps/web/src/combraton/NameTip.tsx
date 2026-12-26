import type { NameTip } from "@combraton/web";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";

/** The app's tooltip around a name of a piece of work that is cut. */
export const nameTip: NameTip = (name, children) => (
  <Tooltip>
    <TooltipTrigger render={children} />
    <TooltipPopup>{name}</TooltipPopup>
  </Tooltip>
);
