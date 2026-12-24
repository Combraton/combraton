// The button "Drawing" leads to the drawing from every page of a piece of work.
import { expect, it } from "vite-plus/test";

import { liveExample } from "./liveExample";

const pages = ["receipt", "compare", "steps", "needsYou"] as const;

it.each(pages)("shows the drawing again when Drawing is pressed on %s", async (at) => {
  const live = liveExample("two-paths");
  await using screen = await live.show({ page: at });
  await screen.getByRole("button", { name: "Drawing", exact: true }).click();
  await expect.element(screen.getByRole("group", { name: "The drawing" })).toBeVisible();
  await expect.element(screen.getByRole("complementary")).not.toBeInTheDocument();
});
