// What a program made, and all that is made from it, never counts as a person: a code, a link, a device
// that pairs over that link, and the codes and links of that device. All of it here over the real routes.
import {
  AuthAccessTokenType,
  AuthEnvironmentBootstrapTokenType,
  AuthStandardClientScopes,
  AuthTokenExchangeGrantType,
  EnvironmentHttpApi,
} from "@combraton-base/contracts";
import { NodeHttpServer } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { Toolkit } from "effect/ai";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";

import * as AuthHttp from "../auth/http.ts";
import * as McpHttpServer from "../mcp/McpHttpServer.ts";
import * as McpToolAccess from "../mcp/McpToolAccess.ts";
import * as PeerLinks from "../peer/PeerLinks.ts";
import { descriptorOf, layerLinkingEnvironment, servePeer } from "../peer/PeerLinks.testkit.ts";
import { refusalOf } from "./onlyAPerson.ts";

class SignInApi extends HttpApi.make("environment").add(EnvironmentHttpApi.groups.auth) {}
const signInRoutes = HttpApiBuilder.layer(SignInApi).pipe(
  Layer.provide(AuthHttp.layer),
  Layer.provide(AuthHttp.layerAuthenticatedAuth),
);
const noTools = Toolkit.make();
const box = descriptorOf("environment-box", "Box", {
  linkClientPairing: true,
  linkPairingForLink: true,
});
const laptop = descriptorOf("environment-laptop", "Laptop");
const phone = { scopes: AuthStandardClientScopes, clientLabel: "Phone" };

/** A server with its own data folder, and another computer that links to it. */
const twoComputers = Effect.gen(function* () {
  const server = yield* servePeer(
    box,
    McpHttpServer.toolkitRegistration(noTools, McpToolAccess.toLayer(noTools, {})),
    signInRoutes,
  );
  const links = Context.get(
    yield* Layer.build(layerLinkingEnvironment(laptop)),
    PeerLinks.PeerLinks,
  );
  const send = (request: HttpClientRequest.HttpClientRequest) =>
    HttpClient.execute(request).pipe(Effect.provide(FetchHttpClient.layer));
  const post = (path: string, token: string, body: unknown) =>
    HttpClientRequest.post(`${server.url}${path}`).pipe(
      HttpClientRequest.bearerToken(token),
      HttpClientRequest.bodyJsonUnsafe(body),
      send,
    );
  const codeFrom = Effect.fnUntraced(function* (path: string, token: string, body: unknown) {
    const answer = yield* post(path, token, body);
    const holding = Schema.Struct({ credential: Schema.String });
    return (yield* Schema.decodeUnknownEffect(holding)(yield* answer.json)).credential;
  });

  /** What whoever holds `token` links the laptop with, and the token of that link. */
  const link = Effect.fnUntraced(function* (token: string, wish: object = {}) {
    const pairingCode = yield* codeFrom("/api/auth/pairing-token", token, wish);
    yield* links.link({ url: server.url, pairingCode, access: "full-access" });
    return (yield* links.resolve(box.environmentId)).token;
  });
  /** Pairs a device over a link, asking as anything that holds its token could, and signs it in. */
  const deviceOver = Effect.fnUntraced(function* (linkToken: string) {
    const code = yield* codeFrom("/api/peer-link/client-pairing", linkToken, phone);
    const answer = yield* HttpClientRequest.post(`${server.url}/oauth/token`).pipe(
      HttpClientRequest.bodyUrlParams({
        grant_type: AuthTokenExchangeGrantType,
        subject_token: code,
        subject_token_type: AuthEnvironmentBootstrapTokenType,
        requested_token_type: AuthAccessTokenType,
      }),
      send,
    );
    const holding = Schema.Struct({ access_token: Schema.String });
    return (yield* Schema.decodeUnknownEffect(holding)(yield* answer.json)).access_token;
  });
  /** For each device that came over a link, whether it may merge. */
  const mayMerge = Effect.map(server.auth.listSessions(), (sessions) =>
    sessions
      .filter(({ client }) => client.label === "Phone · via Laptop")
      .map(({ subject }) => refusalOf("combraton.merge", {}, subject) === null),
  );
  return { server, post, link, deviceOver, mayMerge };
});

it.effect.each([
  { subject: "cli-issued-session", whose: "a program's", person: false },
  { subject: "cli-issued-pairing", whose: "a program's", person: false },
  { subject: "one-time-token", whose: "a person's", person: true },
])("all that a session of $subject makes over links is $whose", ({ subject, person }) =>
  Effect.gen(function* () {
    const { server, post, link, deviceOver, mayMerge } = yield* twoComputers;
    const maker = yield* server.auth.issueSession({ subject });
    const firstLink = yield* link(maker.token);
    const first = yield* deviceOver(firstLink);
    expect(yield* mayMerge).toEqual([person]);

    // The code for one more link, asked over this one.
    const wish = { ...phone, link: { access: "full-access" } };
    const linkCode = yield* post("/api/peer-link/client-pairing", firstLink, wish);
    expect(linkCode.status).toBe(person ? 200 : 403);

    // One step further: the device links again, and pairs another device over its own link.
    yield* deviceOver(yield* link(first));
    expect(yield* mayMerge).toEqual([person, person]);
  }).pipe(Effect.scoped, Effect.provide(NodeHttpServer.layerTest)),
);

it.effect("a person links a computer with a code made for a link, and pairs a phone over it", () =>
  Effect.gen(function* () {
    const { server, link, deviceOver, mayMerge } = yield* twoComputers;
    const person = yield* server.auth.issueSession({ subject: "one-time-token" });
    yield* deviceOver(yield* link(person.token, { purpose: "peer-link", access: "full-access" }));
    expect(yield* mayMerge).toEqual([true]);
  }).pipe(Effect.scoped, Effect.provide(NodeHttpServer.layerTest)),
);
