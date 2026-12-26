// Our words for the app's own sentences, through the library that the app uses for every language.
import {
  GTProvider,
  initializeGT,
  msg,
  part,
  plural,
  setLocale,
  useGT,
  useMessages,
} from "gt-react";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";

// All other browser tests go without our words, so they are asked for here.
const { LANGUAGE_OF_CODE, loadEnglishWords } =
  await vi.importActual<typeof import("./englishWords")>("./englishWords");

// A browser counts in its own language where it does not know the one it is asked for. In Japanese
// "1" and "2" take the same words.
class JapaneseBrowser extends Intl.PluralRules {
  constructor(asked?: Intl.LocalesArgument, options?: Intl.PluralRulesOptions) {
    super(Intl.PluralRules.supportedLocalesOf(asked).length > 0 ? asked : "ja", options);
  }
}

function Words() {
  const m = useMessages();
  const gt = useGT();
  // As in the results of a search in the files.
  const found = [1, 2].map(
    (count) =>
      gt`${plural({ count }, { one: part`${{ count }} match`, other: part`${{ count }} matches` })}`,
  );
  return [m(msg("Rename thread")), m(msg("Copy")), ...found].join(", ");
}

it("says chat where the code says thread, and counts in English in every browser", async () => {
  using _ = vi.spyOn(Intl, "PluralRules", "get").mockReturnValue(JapaneseBrowser);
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
  expect(screen.container.textContent).toBe("Rename chat, Copy, 1 match, 2 matches");
});
