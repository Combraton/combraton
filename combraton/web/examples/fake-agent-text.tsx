// Stands in for the Markdown of the app: titles, tables, lists and text, as much as the examples need.
import { Fragment, type ReactNode } from "react";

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

function blockOf(block: string): ReactNode {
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
  return <p>{block}</p>;
}

/** Draws the Markdown of the examples in the look of the app's chat. */
export const FakeAgentText = ({ text }: { readonly text: string }) => (
  <div className="chat-markdown text-sm leading-relaxed">
    {text.split(/\n{2,}/).map((block, at) => (
      // oxlint-disable-next-line react/no-array-index-key -- the text never changes
      <Fragment key={at}>{blockOf(block)}</Fragment>
    ))}
  </div>
);
