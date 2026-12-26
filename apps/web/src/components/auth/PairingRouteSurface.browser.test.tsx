import {
  AuthOrchestrationReadScope,
  AuthStandardClientScopes,
  authScopeResponse,
} from "@combraton-base/contracts";
import { AsyncResult } from "effect/reactivity";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";

const state = vi.hoisted(() => ({
  connect: vi.fn(),
  submit: vi.fn(),
  session: vi.fn(),
  submitForReal: vi.fn(),
}));

vi.mock("../../connection/onboarding", () => ({ connectPairing: {} }));
vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => state.connect }));
vi.mock("../../environments/primary", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../environments/primary")>();
  state.submitForReal.mockImplementation(actual.submitServerAuthCredential);
  return {
    ...actual,
    peekPairingTokenFromUrl: () => new URLSearchParams(window.location.hash.slice(1)).get("token"),
    stripPairingTokenFromUrl: () => window.history.replaceState(null, "", window.location.pathname),
    submitServerAuthCredential: state.submit,
    fetchSessionState: state.session,
  };
});
vi.mock("../../hostedPairing", () => ({
  // The real sign-in module asks this when it is loaded.
  isHostedStaticApp: () => false,
  readHostedPairingRequest: () => ({ host: "backend.example.com", token: "one-time", label: "" }),
}));

import {
  PrimaryEnvironmentPairingCredentialRejectedError,
  PrimaryEnvironmentRequestError,
} from "../../environments/primary";
import { HostedPairingRouteSurface, PairingRouteSurface } from "./PairingRouteSurface";

it("sends a link's pairing token only after the user confirms the backend", async () => {
  state.connect.mockReset();
  state.connect.mockResolvedValue(AsyncResult.success(undefined));
  await using screen = await render(<HostedPairingRouteSurface />);

  await expect.element(screen.getByText("https://backend.example.com")).toBeVisible();
  expect(state.connect).not.toHaveBeenCalled();

  await screen.getByRole("button", { name: "Add backend" }).click();
  await vi.waitFor(() =>
    expect(state.connect).toHaveBeenCalledExactlyOnceWith({
      host: "backend.example.com",
      pairingCode: "one-time",
    }),
  );
});

// Pasting the pairing address into the tab that asks for a token changes only the part after "#".
it("signs in with a pairing address pasted into the open tab", async () => {
  state.submit.mockReset();
  state.submit.mockResolvedValue(undefined);
  const onAuthenticated = vi.fn();
  await using screen = await render(
    <PairingRouteSurface
      auth={{
        policy: "loopback-browser",
        bootstrapMethods: ["one-time-token"],
        sessionMethods: ["browser-session-cookie"],
        sessionCookieName: "combraton_session",
      }}
      onAuthenticated={onAuthenticated}
    />,
  );
  await expect.element(screen.getByLabelText("Pairing token")).toBeVisible();
  await expect.element(screen.getByText(/The token is in the terminal/)).toBeVisible();
  expect(state.submit).not.toHaveBeenCalled();

  window.location.hash = "token=pasted-token";

  await vi.waitFor(() => expect(onAuthenticated).toHaveBeenCalledOnce());
  expect(state.submit).toHaveBeenCalledExactlyOnceWith("pasted-token");
  expect(window.location.hash).toBe("");
});

const usedToken = new PrimaryEnvironmentPairingCredentialRejectedError({
  providedLength: 10,
  cause: null,
});
const serverError = new PrimaryEnvironmentRequestError({
  operation: "exchange-bootstrap-credential",
  status: 500,
  cause: null,
});
const signedIn = (...scopes: Parameters<typeof authScopeResponse>[0]) => ({
  authenticated: true,
  ...authScopeResponse(scopes),
});
const fullAccess = signedIn(...AuthStandardClientScopes);

// A pairing address works once, so pasted again it holds a used token.
it.each([
  { when: "a used token and full access", failure: usedToken, session: fullAccess, opens: true },
  {
    when: "a used token and limited access",
    failure: usedToken,
    session: signedIn(AuthOrchestrationReadScope),
  },
  { when: "a used token and no session", failure: usedToken, session: { authenticated: false } },
  { when: "a used token and an unreadable session", failure: usedToken, session: null },
  { when: "a server error", failure: serverError, session: fullAccess, asks: false },
  { when: "an empty field", failure: null, session: fullAccess, asks: false },
])("after $when", async ({ failure, session, opens = false, asks = true }) => {
  state.submit.mockReset();
  // Without a failure to fake, the real function refuses the empty field before any request.
  state.submit.mockImplementation((token) =>
    failure ? Promise.reject(failure) : state.submitForReal(token),
  );
  state.session.mockReset();
  state.session.mockImplementation(() =>
    session ? Promise.resolve(session) : Promise.reject(serverError),
  );
  const onAuthenticated = vi.fn();
  await using screen = await render(
    <PairingRouteSurface
      auth={{
        policy: "loopback-browser",
        bootstrapMethods: ["one-time-token"],
        sessionMethods: ["browser-session-cookie"],
        sessionCookieName: "combraton_session",
      }}
      onAuthenticated={onAuthenticated}
    />,
  );
  if (failure) await screen.getByLabelText("Pairing token").fill("used-token");
  await screen.getByRole("button", { name: "Continue" }).click();

  if (opens) {
    await vi.waitFor(() => expect(onAuthenticated).toHaveBeenCalledOnce());
    await expect.element(screen.getByRole("alert")).not.toBeInTheDocument();
  } else {
    await expect.element(screen.getByRole("alert")).toBeVisible();
    expect(onAuthenticated).not.toHaveBeenCalled();
  }
  expect(state.session).toHaveBeenCalledTimes(asks ? 1 : 0);
});
