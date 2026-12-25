// What the questions say about lines that the person had not committed.
import { expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { LeftOut, UncommittedBox } from "./branch-facts.tsx";

it("says of a work that grew from a chat that the changes of the chat count as the person's own", () => {
  const sentence = "What your chat changed before this run counts as yours here.";
  const leftOut = (fromChat: boolean) =>
    renderToStaticMarkup(<LeftOut leftOut fromChat={fromChat} />);
  const goAlong = (fromChat: boolean) =>
    renderToStaticMarkup(
      <UncommittedBox files={["login.ts"]} fromChat={fromChat}>
        {null}
      </UncommittedBox>,
    );
  for (const say of [leftOut, goAlong]) {
    expect(say(true)).toContain(sentence);
    expect(say(false)).not.toContain("your chat");
  }
});
