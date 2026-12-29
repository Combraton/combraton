// The words of an agent on our own pages, drawn by the Markdown of the chat, but with nothing that acts.
import type { Host } from "@combraton/web";
import type { ComponentProps } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import type { MarkdownExtensions } from "../markdown/wordsHast";

// One object, because the renderer keeps what it has read by it.
const inert = { inert: true } as const;

// The same for each set of names.
const withNames = new WeakMap<object, MarkdownExtensions>();

function extensionsFor(names: ComponentProps<Host["AgentText"]>["names"]): MarkdownExtensions {
  if (names === undefined) return inert;
  const made = withNames.get(names) ?? { inert: true, names: names.find };
  withNames.set(names, made);
  return made;
}

/**
 * An agent's Markdown on a page that opens by itself: what is plain is drawn, and links, pictures,
 * cards and all else are only text. Only what `names` finds is drawn as something of ours.
 */
export default function AgentText({ text, names }: ComponentProps<Host["AgentText"]>) {
  return (
    <ChatMarkdown
      text={text}
      cwd={undefined}
      parseRawHtml={false}
      extensions={extensionsFor(names)}
      renderContextReference={names && (({ label }) => <names.Name name={label} />)}
    />
  );
}
