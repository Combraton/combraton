// The app's own call that shows any path in an editor. On a Mac it can start an app or a script, so it is
// for a person, as our own call is that opens the files of a run.
import { expect, it } from "@effect/vitest";

import { RPC_REQUIRED_SCOPES } from "../auth/RpcAuthorization.ts";
import { refusalOf } from "./onlyAPerson.ts";

const method = "shell.openInEditor";
const payload = { cwd: "/Applications/Calculator.app", editor: "file-manager" };

it("the app still has a call of this name", () => {
  expect(Object.keys(RPC_REQUIRED_SCOPES)).toContain(method);
});

it.each(["cli-issued-session", "cli-issued-pairing", "mcp-client", undefined])(
  "a program with a key (%s) cannot open anything with it",
  (subject) => {
    expect(refusalOf(method, payload, subject)?.message).toContain("Only a person can do this");
  },
);

it.each(["one-time-token", "administrative-bootstrap", "desktop-bootstrap", "cloud-connect"])(
  "a person who signed in (%s) still can",
  (subject) => {
    expect(refusalOf(method, payload, subject)).toBeNull();
  },
);
