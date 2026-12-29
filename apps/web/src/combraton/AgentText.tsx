// The words of an agent on our own pages, drawn by the Markdown of the chat, but with nothing that acts.
import ChatMarkdown from "../components/ChatMarkdown";

// One object, because the renderer keeps what it has read by it.
const inert = { inert: true } as const;

/** An agent's Markdown on a page that opens by itself: links, pictures and HTML are only text. */
export default function AgentText({ text }: { readonly text: string }) {
  return <ChatMarkdown text={text} cwd={undefined} parseRawHtml={false} extensions={inert} />;
}
