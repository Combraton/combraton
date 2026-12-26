// What Codex wants beyond the command that it asks about, in words for the person.
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as CodexSchema from "effect-codex-app-server/schema";

const Rights = CodexSchema.CommandExecutionRequestApprovalParams__AdditionalPermissionProfile;
type Files = NonNullable<(typeof Rights.Type)["fileSystem"]>;
type Place = NonNullable<Files["entries"]>[number]["path"];

const readRights = Schema.decodeUnknownOption(Rights, { onExcessProperty: "error" });
const readHost = Schema.decodeUnknownOption(
  CodexSchema.CommandExecutionRequestApprovalParams__NetworkApprovalContext,
  { onExcessProperty: "error" },
);

/** A wish that nobody here can read. */
export const somethingElse = "do something more that Combraton cannot name.";

function placeName(place: Place): string {
  if (place.type === "path") return place.path;
  if (place.type === "glob_pattern") return `every place that fits ${place.pattern}`;
  const { value } = place;
  switch (value.kind) {
    case "root":
      return "every folder of this computer";
    case "minimal":
      return "the folders of the system";
    case "tmpdir":
      return "the folder for temporary files";
    case "slash_tmp":
      return "/tmp";
    case "project_roots":
      return value.subpath ? `${value.subpath} in the project` : "the whole project";
    case "unknown":
      return [value.path, value.subpath].filter(Boolean).join("/");
  }
}

function ofFiles({ read, write, entries }: Files): readonly string[] {
  return [
    ...(read ?? []).map((path) => `read ${path}`),
    ...(write ?? []).map((path) => `change ${path}`),
    // What is denied is no wish for more.
    ...(entries ?? []).flatMap(({ access, path }) =>
      access === "deny" ? [] : [`${access === "read" ? "read" : "change"} ${placeName(path)}`],
    ),
  ];
}

function ofRights(sent: unknown): readonly string[] {
  const rights = Option.getOrNull(readRights(sent));
  if (rights === null) return [somethingElse];
  const network = rights.network?.enabled ? ["use the network"] : [];
  const all = [...(rights.fileSystem ? ofFiles(rights.fileSystem) : []), ...network];
  return all.length === 0 ? [somethingElse] : all;
}

const ofHost = (sent: unknown): string =>
  Option.match(readHost(sent), {
    onNone: () => somethingElse,
    onSome: ({ host, protocol }) => `reach ${host} over ${protocol}`,
  });

/**
 * What a request wants beyond its command, each as "read /etc". `sent` is the request as Codex sent
 * it, and `known` are the fields that this app knows. A wish that nobody here can read is told too.
 */
export function moreRights(sent: unknown, known: readonly string[]): readonly string[] {
  if (typeof sent !== "object" || sent === null) return [];
  const asked = new Map<string, unknown>(Object.entries(sent));
  const rights = asked.get("additionalPermissions") ?? null;
  const host = asked.get("networkApprovalContext") ?? null;
  const computer = asked.get("environmentId") ?? "local";
  const isOther = (asked.get("kind") ?? "command") !== "command";
  const isUnknown = [...asked].some(([name, value]) => value !== null && !known.includes(name));
  return [
    ...new Set([
      ...(rights === null ? [] : ofRights(rights)),
      ...(host === null ? [] : [ofHost(host)]),
      ...(computer === "local" ? [] : ["run this on another computer"]),
      ...(isOther || isUnknown ? [somethingElse] : []),
    ]),
  ];
}
