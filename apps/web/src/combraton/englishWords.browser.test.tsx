// Our words for the app's own sentences, through the library that the app uses for every language.
import { getMessages, GTProvider, msg, setLocale, useMessages } from "gt-react";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";

function Words() {
  const m = useMessages();
  return [msg("Rename thread"), msg("Copy"), msg("Say when it is done")]
    .map((one) => m(one))
    .join(", ");
}

it("says chat where the code says thread, and leaves every other sentence as it is", async () => {
  await setLocale("en");
  await using screen = await render(
    <GTProvider>
      <Words />
    </GTProvider>,
  );
  expect(screen.container.textContent).toBe("Rename chat, Copy, Say when it is done");
});

it("leaves the other languages alone", async () => {
  await setLocale("de");
  await using _english = { [Symbol.asyncDispose]: () => setLocale("en") };
  const m = await getMessages();
  expect(m(msg("Copy"))).toBe("Kopieren");
});
