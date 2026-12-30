// The address of the examples page says what it shows, so that a picture can be taken again.
import {
  plainDrawing,
  type ProjectPage,
  type TemplatePlace,
  wholeTabs,
  type WorkPlace,
} from "../src/index.ts";
import { pages as named } from "./works.ts";

/** What the page shows, and the `example` that its address names: a piece of work, a page of the project, or our small parts. */
export type Shown =
  | { readonly kind: "work"; readonly workId: string; readonly place: WorkPlace }
  | {
      readonly kind: "project";
      readonly page: ProjectPage;
      readonly template: TemplatePlace | null;
    }
  | { readonly kind: "projects" | "schedules"; readonly example: string }
  | { readonly kind: "chat"; readonly chatId: string }
  | { readonly kind: "start"; readonly example: string }
  | { readonly kind: "parts" };

const pages = [
  "drawing",
  "workflow",
  "steps",
  "needsYou",
  "schedule",
  "compare",
  "receipt",
  "again",
  "from",
] as const;

/** The example that an address names. It decides how the fake server answers. */
export const exampleOf = (address: string): string =>
  new URLSearchParams(address).get("example") ?? "running";

/** Reads the address. Every name that is not a page of its own is an example of a piece of work. */
export function readAddress(address: string): Shown {
  const query = new URLSearchParams(address);
  const example = exampleOf(address);
  const page = named[example];
  if (page === "start" || page === "projects" || page === "schedules") {
    return { kind: page, example };
  }
  if (page !== undefined) {
    const id = query.get("template");
    const template = id === null ? null : { id, stepId: query.get("step") };
    return { kind: "project", page, template };
  }
  if (example === "parts") return { kind: "parts" };
  if (example === "chat") return { kind: "chat", chatId: query.get("chat") ?? "running-chat-read" };
  const paths = (["both", "one"] as const).find((one) => one === query.get("paths"));
  const whole = wholeTabs.find((one) => one === query.get("whole"));
  const place: WorkPlace = {
    page: pages.find((one) => one === query.get("page")) ?? plainDrawing.page,
    runId: query.get("run"),
    stepId: query.get("step"),
    ...(paths ? { paths } : {}),
    ...(whole ? { whole } : {}),
  };
  return { kind: "work", workId: example, place };
}

/** The example on screen, where it is one of that page. Else the plain one. */
export function exampleFor(page: ProjectPage): string {
  const here = exampleOf(location.search);
  return named[here] === page ? here : page;
}

/** Writes the address for one of the examples, and leaves light or dark as it is. */
export function addressOf(example: string, more: Record<string, string | null> = {}): string {
  const query = new URLSearchParams({ example });
  for (const [name, value] of Object.entries(more)) if (value !== null) query.set(name, value);
  if (new URLSearchParams(location.search).has("dark")) query.set("dark", "");
  return `?${query}`;
}
