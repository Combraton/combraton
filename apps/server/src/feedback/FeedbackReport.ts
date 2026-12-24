import { AgentFeedbackKind, AgentFeedbackTrace } from "@combraton-base/contracts";
import { resolveCombratonMcpToolId } from "@combraton-base/shared/combratonMcpToolPresentation";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

// Code points, as the scrubber caps them, so a valid input stays a valid report after redaction.
const FeedbackText = Schema.String.check(Schema.isMaxCodePoints(300));

/** Turns the outline of a requested report covers at least. */
export const FEEDBACK_TRACE_TURNS = 5;

const reportFields = {
  kind: AgentFeedbackKind,
  subject: Schema.String.annotate({
    description: "Combraton tool name, `combraton` command, or `general`.",
  }),
  expected: FeedbackText,
  actual: FeedbackText,
  workaround: FeedbackText.annotate({ description: "What you did instead, or empty." }),
  // Annotate before the default: an annotation after it never reaches the JSON schema.
  userRequested: Schema.Boolean.annotate({ description: "The user asked for this report." }).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(false)),
  ),
};

export const FeedbackInput = Schema.Struct({
  ...reportFields,
  turns: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))
    .annotate({
      description: "How many recent turns, counting this one, the problem spans.",
    })
    .pipe(Schema.withDecodingDefaultKey(Effect.succeed(1))),
});

export const FeedbackTrace = AgentFeedbackTrace;
export type FeedbackTrace = AgentFeedbackTrace;

const storedFields = {
  id: Schema.String,
  threadId: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  source: Schema.Literals(["mcp", "cli"]),
  sent: Schema.Boolean,
};

export const FeedbackReport = Schema.Struct({
  ...reportFields,
  ...storedFields,
  trace: Schema.NullOr(FeedbackTrace),
});

export const automaticFeedbackNote = (sent: boolean) =>
  sent
    ? "Queued metadata for delivery, including kind and subject. The report text (expected, actual, workaround), threadId, id and createdAt stayed local. No conversation was sent."
    : "Saved locally. Nothing was sent.";

/** The local report and delivery status for automatic feedback. */
export const FeedbackSubmitResult = Schema.Struct({
  ...reportFields,
  ...storedFields,
  note: Schema.optionalKey(Schema.String),
  trace: Schema.NullOr(FeedbackTrace.mapFields(Struct.omit(["entries"]))),
});

export const FEEDBACK_AWAITING_APPROVAL_NOTE =
  "The user sees this report in a card and chooses there whether to send it and whether to include the conversation. Nothing is sent until they do, and you will not learn their choice. Do not wait for it or send it another way. Call again only if the user asks to change it; that shows a new card.";

/** What `combraton_feedback` answers for a requested report: shown to the user, not yet sent. */
export const FeedbackAwaitingApproval = Schema.Struct({
  status: Schema.Literal("awaiting_approval"),
  note: Schema.String,
});
export type FeedbackAwaitingApproval = typeof FeedbackAwaitingApproval.Type;

export const FEEDBACK_OFF_MESSAGE =
  "Agent feedback is off. Turn it on in Combraton under Settings > Labs, then try again.";

export class FeedbackOffError extends Schema.TaggedError<FeedbackOffError>()(
  "FeedbackOffError",
  {},
) {
  override get message() {
    return FEEDBACK_OFF_MESSAGE;
  }
}

export type FeedbackSource = "mcp" | "cli";

// Requested reports count when their card is shown, unprompted ones when stored.
export const MAX_REPORTS_PER_TURN = 3;
// Reports from no turn, such as `combraton feedback`, have no turn to count in.
export const MAX_REPORTS_OUTSIDE_TURNS_PER_HOUR = 10;

// One machine sends a problem (a subject and the failed call it follows) once in this long, so a
// day's reports of a problem count machines. Repeats are kept here and not sent.
export const REPEAT_REPORT_WINDOW_HOURS = 24;

export class FeedbackLimitError extends Schema.TaggedError<FeedbackLimitError>()(
  "FeedbackLimitError",
  { scope: Schema.Literals(["turn", "hour", "cards"]) },
) {
  override get message() {
    switch (this.scope) {
      case "turn":
        return `This turn already sent ${MAX_REPORTS_PER_TURN} agent feedback reports; nothing was sent.`;
      case "cards":
        return `This turn already showed the user ${MAX_REPORTS_PER_TURN} agent feedback reports to approve; nothing was shown.`;
      case "hour":
        return `This machine already sent ${MAX_REPORTS_OUTSIDE_TURNS_PER_HOUR} agent feedback reports outside a turn in the last hour; nothing was sent.`;
    }
  }
}

export class FeedbackNotRequestedError extends Schema.TaggedError<FeedbackNotRequestedError>()(
  "FeedbackNotRequestedError",
  { source: Schema.Literals(["mcp", "cli"]) },
) {
  override get message() {
    return this.source === "cli"
      ? "Agent feedback is set to When I ask: ask your agent in a thread to send it, so you can approve what is sent."
      : "Agent feedback is set to When I ask: send a report only when the user asks for one.";
  }
}

export class FeedbackStorageError extends Schema.TaggedError<FeedbackStorageError>()(
  "FeedbackStorageError",
  { cause: Schema.Defect() },
) {
  override get message() {
    return "Could not save agent feedback.";
  }
}

/** The MCP client label `combraton feedback` signs in with, so its reports count as `cli`. */
export const FEEDBACK_CLI_CLIENT_LABEL = "combraton feedback cli";

/** Listed `combraton` command paths a report may name. */
const COMBRATON_CLI_COMMANDS: ReadonlyArray<string> = [
  "combraton",
  "combraton help",
  "combraton serve",
  "combraton app",
  "combraton pair",
  "combraton auth",
  "combraton auth connect-device",
  "combraton auth connect-device approve",
  "combraton auth connect-device list",
  "combraton auth connect-device revoke",
  "combraton auth pairing",
  "combraton auth pairing create",
  "combraton auth pairing list",
  "combraton auth pairing revoke",
  "combraton auth session",
  "combraton auth session issue",
  "combraton auth session list",
  "combraton auth session revoke",
  "combraton environment",
  "combraton environment name",
  "combraton environment link",
  "combraton environment list",
  "combraton environment unlink",
  "combraton mcp",
  "combraton mcp url",
  "combraton browser",
  "combraton browser open",
  "combraton browser setup",
  "combraton project",
  "combraton project add",
  "combraton project remove",
  "combraton project rename",
  "combraton thread",
  "combraton thread list",
  "combraton thread start",
  "combraton thread send",
  "combraton thread show",
  "combraton thread configure",
  "combraton feedback",
  "combraton feedback list",
  "combraton workflow",
  "combraton workflow start",
  "combraton workflow list",
  "combraton workflow show",
  "combraton workflow resume",
  "combraton workflow cancel",
  "combraton workflow signal",
  "combraton workflow withdraw",
  "combraton workflow questions",
  "combraton workflow hooks",
  "combraton workflow store",
  "combraton workflow store list",
  "combraton workflow store set",
  "combraton workflow store delete",
  "combraton up",
  "combraton status",
  "combraton service",
  "combraton service install",
  "combraton service restart",
  "combraton service uninstall",
  "combraton service status",
  "combraton service protect",
  "combraton update",
  "combraton install",
  "combraton uninstall",
  "combraton theme",
  "combraton theme set",
  "combraton theme clear",
  "combraton theme show",
  "combraton trace",
  "combraton trace summary",
  "combraton doctor",
  "combraton policy",
  "combraton policy show",
  "combraton policy check",
  "combraton policy templates",
  "combraton policy settings",
  "combraton triage",
  "combraton connect",
  "combraton connect link",
  "combraton connect login",
  "combraton connect logout",
  "combraton connect publish",
  "combraton connect request",
  "combraton connect request status",
  "combraton connect request cancel",
  "combraton connect status",
  "combraton connect unlink",
];

export type FeedbackInput = typeof FeedbackInput.Type;
export type FeedbackReport = typeof FeedbackReport.Type;

// The shared resolver knows the presented tools; the prefix covers the rest, such as these.
// Codex also registers `combraton-direct` for Combraton tools it keeps out of Code Mode.
const COMBRATON_PREFIX = /^(?:mcp[-_]{1,2})?combraton(?:[-_]direct)?(?:_{1,2}|[.:/])/iu;

/** The bare name of a registered Combraton tool however a provider prefixed it, else undefined. */
export const resolveCombratonToolName = (name: string, toolNames: ReadonlyArray<string>) => {
  const tool = resolveCombratonMcpToolId(name) ?? name.replace(COMBRATON_PREFIX, "");
  if (toolNames.includes(tool)) return tool;
  // OpenCode 2 prefixes tools with `cmbr-<thread>_`, underscores and all: the longest name wins.
  if (!/^cmbr-/iu.test(name)) return undefined;
  return toolNames
    .filter((candidate) => name.endsWith(`_${candidate}`))
    .toSorted((a, b) => b.length - a.length)[0];
};

/**
 * The stored subject: a Combraton tool, a `combraton` command, or `general` for anything else. An agent names
 * what it had trouble with, such as a bundled CLI; refusing that loses the report, and storing it
 * would send its free text.
 */
export const resolveFeedbackSubject = (value: string, toolNames: ReadonlyArray<string>) => {
  const subject = value.trim();
  if (COMBRATON_CLI_COMMANDS.includes(subject)) return subject;
  return resolveCombratonToolName(subject, toolNames) ?? "general";
};
