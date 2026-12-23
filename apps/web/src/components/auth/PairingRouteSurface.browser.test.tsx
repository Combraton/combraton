import { AsyncResult } from "effect/reactivity";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";

const state = vi.hoisted(() => ({ connect: vi.fn(), submit: vi.fn(), session: vi.fn() }));

vi.mock("../../connection/onboarding", () => ({ connectPairing: {} }));
vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => state.connect }));
vi.mock("../../environments/primary", () => ({
  peekPairingTokenFromUrl: () => new URLSearchParams(window.location.hash.slice(1)).get("token"),
  stripPairingTokenFromUrl: () => window.history.replaceState(null, "", window.location.pathname),
  submitServerAuthCredential: state.submit,
  fetchSessionState: state.session,
}));
vi.mock("../../hostedPairing", () => ({
  readHostedPairingRequest: () => ({ host: "backend.example.com", token: "one-time", label: "" }),
}));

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
  expect(state.submit).not.toHaveBeenCalled();

  window.location.hash = "token=pasted-token";

  await vi.waitFor(() => expect(onAuthenticated).toHaveBeenCalledOnce());
  expect(state.submit).toHaveBeenCalledExactlyOnceWith("pasted-token");
  expect(window.location.hash).toBe("");
});

// A pairing address works once, so pasted again it holds a wrong token.
it.each([
  { browser: "a signed-in browser goes into the app", authenticated: true },
  { browser: "a browser without a session says why it failed", authenticated: false },
])("after a wrong pairing token, $browser", async ({ authenticated }) => {
  state.submit.mockReset();
  state.submit.mockRejectedValue(new Error("Invalid pairing token"));
  state.session.mockReset();
  state.session.mockResolvedValue({ authenticated });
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
  await screen.getByLabelText("Pairing token").fill("used-token");
  await screen.getByRole("button", { name: "Continue" }).click();

  if (authenticated) {
    await vi.waitFor(() => expect(onAuthenticated).toHaveBeenCalledOnce());
    await expect.element(screen.getByText("Invalid pairing token")).not.toBeInTheDocument();
  } else {
    await expect.element(screen.getByText("Invalid pairing token")).toBeVisible();
    expect(onAuthenticated).not.toHaveBeenCalled();
  }
});
