// Stands in for the Markdown of the app: titles, tables, lists and text, as much as the examples need.
import { Fragment, type ReactNode } from "react";

import type { Host, OwnNames } from "../src/index.ts";

const cellsOf = (line: string) =>
  line
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

function Table({ lines }: { readonly lines: readonly string[] }) {
  const [head = "", , ...rows] = lines;
  return (
    <table>
      <thead>
        <tr>
          {cellsOf(head).map((words) => (
            <th key={words}>{words}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row}>
            {cellsOf(row).map((words, at) => (
              // oxlint-disable-next-line react/no-array-index-key -- a cell is its place in the row
              <td key={at}>{words}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function blockOf(block: string, names: OwnNames | undefined): ReactNode {
  const lines = block.split("\n");
  if (block.startsWith("# ")) return <h1>{block.slice(2)}</h1>;
  if (block.startsWith("## ")) return <h2>{block.slice(3)}</h2>;
  if (block.startsWith("|")) return <Table lines={lines} />;
  if (block.startsWith("- ")) {
    return (
      <ul>
        {lines.map((line) => (
          <li key={line}>{line.slice(2)}</li>
        ))}
      </ul>
    );
  }
  return <p>{names ? withNames(block, names) : block}</p>;
}

// The names of steps, as the app finds them. The examples have them only in plain text.
function withNames(text: string, { find, Name }: OwnNames): ReactNode {
  let end = 0;
  const parts = find(text, false).map(({ at, length, name }) => {
    const before = text.slice(end, at);
    end = at + length;
    return (
      <Fragment key={at}>
        {before}
        <Name name={name} />
      </Fragment>
    );
  });
  return [...parts, text.slice(end)];
}

/** Draws the Markdown of the examples in the look of the app's chat. */
export const FakeAgentText: Host["AgentText"] = ({ text, names }) => (
  <div className="chat-markdown text-sm leading-relaxed">
    {text.split(/\n{2,}/).map((block, at) => (
      // oxlint-disable-next-line react/no-array-index-key -- the text never changes
      <Fragment key={at}>{blockOf(block, names)}</Fragment>
    ))}
  </div>
);
