// The hint how to change a step. It is for the first time only.
import { describe, expect, it } from "vite-plus/test";

import { opener, showAgain, showDrawing } from "./drawnExample";

const hint = "Click a step to change it, or to add one after it.";

describe("the hint how to change a step", () => {
  it("stands over a drawing until a step was opened, and never comes back", async () => {
    {
      await using screen = await showDrawing();
      await expect.element(screen.getByText(hint)).toBeVisible();
      opener("read").click();
      await expect.element(screen.getByText(hint)).not.toBeInTheDocument();
      await screen.getByRole("button", { name: "Close", exact: true }).click();
      await expect.element(screen.getByRole("button", { name: "Close" })).not.toBeInTheDocument();
      await expect.element(screen.getByText(hint)).not.toBeInTheDocument();
    }
    await using again = await showAgain();
    await expect.element(again.getByRole("button", { name: "Read the goal" })).toBeVisible();
    await expect.element(again.getByText(hint)).not.toBeInTheDocument();
  });

  it("goes away when a step was opened in another window", async () => {
    await using screen = await showDrawing();
    await expect.element(screen.getByText(hint)).toBeVisible();
    localStorage.setItem("combraton.opened-a-step", "yes");
    window.dispatchEvent(new StorageEvent("storage"));
    await expect.element(screen.getByText(hint)).not.toBeInTheDocument();
  });
});
