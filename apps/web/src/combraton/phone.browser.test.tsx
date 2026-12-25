// The drawing on a phone, where the words beside its lines have the least room.
import { expect, it } from "vite-plus/test";

import { liveExample } from "./liveExample";

it("keeps the words of an arrow off the words of a loop", async () => {
  await using screen = await liveExample("edit").show({}, 360);
  await expect.element(screen.getByText("reviewed code")).toBeInTheDocument();
  const reason = screen.getByText(/^Goes back if the review finds problems/).element();
  const handedOn = screen.getByText("reviewed code").element().getBoundingClientRect();
  expect(handedOn.height).toBeGreaterThan(0);
  expect(reason.getBoundingClientRect().top).toBeGreaterThanOrEqual(handedOn.bottom);
});
