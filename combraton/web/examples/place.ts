// The address of the examples page says what it shows, so that a picture can be taken again.
import { plainDrawing, type ProjectPage, type WorkPlace } from "../src/index.ts";

/** What the page shows: a piece of work, a page of the project, or our small parts. */
export type Shown =
  | { readonly kind: "work"; readonly workId: string; readonly place: WorkPlace }
  | { readonly kind: "project"; readonly page: ProjectPage }
  | { readonly kind: "chat"; readonly chatId: string }
  | { readonly kind: "start" }
  | { readonly kind: "parts" };

const pages = ["drawing", "needsYou", "compare", "receipt"] as const;
const projectPages = ["memory", "templates", "rules"] as const;

/** Reads the address. Every name that is not a page of its own is an example of a piece of work. */
export function readAddress(address: string): Shown {
  const query = new URLSearchParams(address);
  const example = query.get("example") ?? "running";
  const projectPage = projectPages.find((page) => page === example);
  if (projectPage) return { kind: "project", page: projectPage };
  if (example === "start" || example === "parts") return { kind: example };
  if (example === "chat") return { kind: "chat", chatId: query.get("chat") ?? "running-chat-read" };
  const place: WorkPlace = {
    page: pages.find((page) => page === query.get("page")) ?? plainDrawing.page,
    runId: query.get("run"),
    stepId: query.get("step"),
  };
  return { kind: "work", workId: example, place };
}

/** Writes the address for one of the examples, and leaves light or dark as it is. */
export function addressOf(example: string, more: Record<string, string | null> = {}): string {
  const query = new URLSearchParams({ example });
  for (const [name, value] of Object.entries(more)) if (value !== null) query.set(name, value);
  if (new URLSearchParams(location.search).has("dark")) query.set("dark", "");
  return `?${query}`;
}
