// What the tests of the chat about the whole workflow share: its box, its lines, and a server to ask.
import type { AskLine, Calls, Host } from "@combraton/web";
import { page } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

/** A button by its whole name. */
export const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });

/** The box in which the person writes to the whole workflow. */
export const box = page.getByRole("textbox", { name: "To the whole workflow" });

/** What the tab "Chat" shows over the box. */
export const chat = page.getByRole("tabpanel", { name: "Chat" });

/** Something that is said in the chat. */
export const said = (text: string | RegExp) => chat.getByText(text);

/** An example whose server keeps what is asked. `answer` is how it takes the words. */
export function asking(
  name: string,
  {
    answer = async () => undefined,
    host = {},
  }: { answer?: () => Promise<unknown>; host?: Partial<Host> } = {},
) {
  const asked: Parameters<Calls["askWorkflow"]>[0][] = [];
  const askWorkflow: Calls["askWorkflow"] = async (input) => {
    asked.push(input);
    await answer();
    return { chatId: name };
  };
  const live = liveExample(name, () => ({ askWorkflow }), { host });
  return { ...live, asked };
}

/** Words of the person in the chat. */
export const person = (key: string, text: string): AskLine => ({
  key,
  at: "2026-12-24T10:12:00.000Z",
  who: "person",
  text,
  isWaiting: false,
});
