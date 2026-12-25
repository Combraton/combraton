// Our words for the app's own sentences, through the library that the app uses for every language.
import { GTProvider, initializeGT, msg, setLocale, useMessages } from "gt-react";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";

function Words() {
  const m = useMessages();
  return [msg("Rename thread"), msg("Copy"), msg("Say when it is done")]
    .map((one) => m(one))
    .join(", ");
}

it("says chat where the code says thread, and leaves every other sentence as it is", async () => {
  // All other browser tests go without our words, so they are asked for here.
  const { LANGUAGE_OF_CODE, loadEnglishWords } =
    await vi.importActual<typeof import("./englishWords")>("./englishWords");
  initializeGT({
    defaultLocale: LANGUAGE_OF_CODE,
    locales: ["en"],
    loadTranslations: loadEnglishWords,
  });
  await setLocale("en");
  await using screen = await render(
    <GTProvider>
      <Words />
    </GTProvider>,
  );
  expect(screen.container.textContent).toBe("Rename chat, Copy, Say when it is done");
});
