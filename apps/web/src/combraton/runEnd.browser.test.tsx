// What a finished drawing says when its changed files cannot be read.
import { expect, it } from "vite-plus/test";

import { liveExample } from "./liveExample";

it("never says Finished without a word about the folder, and reads again when asked", async () => {
  let isLost = true;
  const live = liveExample("done", (base) => ({
    runFiles: (input) => (isLost ? Promise.reject(new Error("no answer")) : base.runFiles(input)),
  }));
  await using screen = await live.show();
  // The bar says it, and the result beside it too. Another try at one place mends both.
  const drawing = screen.getByRole("main");
  await expect.element(drawing.getByText("Something went wrong.")).toBeVisible();
  isLost = false;
  await drawing.getByRole("button", { name: "Try again" }).click();
  const said = screen.getByText("Finished. Not in your folder yet.");
  await expect.element(said).toBeVisible();
  await expect.element(said).toHaveAttribute("role", "status");
  await expect.element(screen.getByRole("alert")).not.toBeInTheDocument();
  // The merge window is one click from here, so it says what the receipt would have said.
  await screen.getByRole("button", { name: "Merge into your folder" }).click();
  const limit = "A command proves only what it looks at.";
  await expect.element(screen.getByRole("dialog").getByText(limit)).toBeVisible();
});
