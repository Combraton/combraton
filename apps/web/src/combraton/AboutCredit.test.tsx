import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { AboutCredit } from "./AboutCredit";

it("says what we are built on, and that the T3 team did not make it", () => {
  const page = renderToStaticMarkup(<AboutCredit />);

  expect(page).toMatch(/Based on T3 Code v\d+\.\d+\.\d+ \(MIT licence\)/);
  expect(page).toContain("Not made or endorsed by");
});
