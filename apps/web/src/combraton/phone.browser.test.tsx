// The drawing on a phone, where the words beside its lines have the least room.
import { expect, it } from "vite-plus/test";

import { liveExample } from "./liveExample";

it("keeps the words of an arrow off the words of a loop", async () => {
  await using screen = await liveExample("edit").show({}, 360);
  const loop = screen.getByLabelText("Loops").getByText("Review loop");
  const arrow = screen.getByText("reviewed code");
  await expect.element(loop).toBeInTheDocument();
  const words = loop.element().parentElement!.getBoundingClientRect();
  const handedOn = arrow.element().getBoundingClientRect();
  expect(handedOn.height).toBeGreaterThan(0);
  expect(words.left).toBeGreaterThanOrEqual(handedOn.right);
});
