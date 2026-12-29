// Telegram with our real server, the app's real place for secrets, and a made up Telegram.
import type { WorkView } from "@combraton/drawing/views";
import { layer as layerMemory } from "@combraton/memory";
import type { RunEvent } from "@combraton/runner";
import {
  FakeDrawingRuns,
  layerFakeDrawingRuns,
  layerFakeRunFolders,
  onWindows,
} from "@combraton/runner/testing";
import { CombratonServer, layer as layerServer, Projects } from "@combraton/server";
import { Telegram } from "@combraton/telegram";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { HttpClient, HttpClientResponse } from "effect/http";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import { layerFromPath } from "./database.ts";
import { layerNoAgents } from "./noAgentsTestkit.ts";
import { layerTelegramOver } from "./telegram.ts";

const secret = "ABC-DEF1234ghIkl-zyx57W2v1u123ew11";
const botKey = `123456:${secret}`;
const chat = '"chat":{"id":1111111,"first_name":"Ada","type":"private"}';
const from = '"from":{"id":1111111,"is_bot":false,"first_name":"Ada"}';

const makeTelegram = Effect.gen(function* () {
  const updates = yield* Queue.unbounded<string>();
  const calls = yield* Queue.unbounded<{ method: string; body: string; messageId: number }>();
  let messageId = 364;
  const client = HttpClient.make((request, url) =>
    Effect.gen(function* () {
      const method = url.pathname.split("/").at(-1) ?? "";
      const bytes = request.body._tag === "Uint8Array" ? request.body.body : new Uint8Array();
      const body = new TextDecoder().decode(bytes);
      if (method === "sendMessage") messageId++;
      let result = `{"message_id":${messageId}}`;
      if (method === "getMe") result = '{"id":123456,"is_bot":true,"username":"my_helper_bot"}';
      else if (method === "answerCallbackQuery") result = "true";
      else if (method === "getUpdates") {
        result = body.includes('"timeout":0') ? "[]" : `[${yield* Queue.take(updates)}]`;
      }
      if (method !== "getUpdates") yield* Queue.offer(calls, { method, body, messageId });
      return HttpClientResponse.fromWeb(request, new Response(`{"ok":true,"result":${result}}`));
    }),
  );
  const next = Effect.fnUntraced(function* (wanted: string) {
    let call = yield* Queue.take(calls);
    while (call.method !== wanted) call = yield* Queue.take(calls);
    return call;
  });
  return { layer: Layer.succeed(HttpClient.HttpClient, client), updates, next };
});

const until = Effect.fnUntraced(function* <A, E>(
  stream: Stream.Stream<A, E>,
  isThere: (value: A) => boolean,
) {
  yield* stream.pipe(Stream.filter(isThere), Stream.runHead);
});

const workflow = {
  format: "combraton.workflow/1",
  name: "Test it",
  summary: "",
  useWhen: "",
  blanks: [],
  loops: [],
  steps: [
    { kind: "check", id: "tests", name: "Tests", command: "npm test", after: [] },
    {
      kind: "question",
      id: "decide",
      name: "Your decision",
      question: "Keep it?",
      answers: [
        { say: "Keep it", then: "continue" },
        { say: "Stop here", then: "end" },
      ],
      after: ["tests"],
    },
  ],
} satisfies WorkView["workflow"];

const asks: readonly RunEvent[] = [
  { type: "stepStarted", stepId: "tests", round: 1, chatId: null, brief: null, filesBefore: null },
  { type: "checkEnded", stepId: "tests", round: 1, command: "npm test", exitCode: 0, output: "" },
  { type: "stepStarted", stepId: "decide", round: 1, chatId: null, brief: null, filesBefore: null },
  { type: "asked", stepId: "decide", requestId: "request-1" },
];

it.live("a question of a run goes to Telegram, and the tap there reaches the run", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a data folder é " });
    yield* fs.makeDirectory(path.join(folder, ".git"));
    const telegram = yield* makeTelegram;
    const database = path.join(folder, "combraton.sqlite");
    const context = yield* Layer.build(
      layerTelegramOver.pipe(
        Layer.provideMerge(layerServer),
        Layer.provide(layerNoAgents),
        Layer.provide(layerFakeRunFolders),
        Layer.provideMerge(layerFakeDrawingRuns),
        Layer.provide(layerMemory),
        Layer.provide(layerFromPath(database)),
        Layer.provide(
          Layer.succeed(Projects, {
            folderOf: () => Effect.succeed(folder),
            placeOf: (name) => Effect.succeed({ name, kind: "own" }),
            topOf: (top) => Effect.succeed(top),
          }),
        ),
        Layer.provide(telegram.layer),
        Layer.provideMerge(ServerConfig.layerTest(folder, folder)),
        Layer.provide(NodeCrypto.layer),
      ),
    );
    const page = { ...Context.get(context, CombratonServer), ...Context.get(context, Telegram) };
    const { secretsDir } = Context.get(context, ServerConfig.ServerConfig);
    const keyFile = path.join(secretsDir, "combraton-telegram-bot-key.bin");

    yield* page.connectTelegram({ botKey });
    expect(yield* fs.readFileString(keyFile)).toBe(botKey);
    // Windows has no modes. There only the folder of the person keeps others out.
    expect(Number((yield* fs.stat(keyFile)).mode) & 0o777).toBe(onWindows ? 0o666 : 0o600);

    yield* Queue.offer(
      telegram.updates,
      `{"update_id":1,"message":{"message_id":1,${from},${chat},"date":1,"text":"/start"}}`,
    );
    yield* until(page.watchTelegram(), ({ accounts }) => accounts.length === 1);
    yield* page.allowTelegramAccount({ accountId: "1111111", allowed: true });

    const { workId } = yield* page.createWork({
      projectId: "project-1",
      goal: "Go",
      from: { kind: "workflow", workflow },
      chatId: null,
    });
    yield* page.saveProjectSetup({
      projectId: "project-1",
      setup: { prepareCommand: null, copyFiles: [] },
    });
    const { runId } = yield* page.startRun({ workId, seen: 1 });
    const { push, orders } = Context.get(context, FakeDrawingRuns);
    for (const event of asks) yield* push(runId, event);
    let sent = yield* telegram.next("sendMessage");
    while (!sent.body.includes("Keep it?")) sent = yield* telegram.next("sendMessage");
    const button = /"callback_data":"(choose:0:[\w-]+)"/.exec(sent.body)?.[1];
    expect(button).toBeDefined();

    yield* Queue.offer(
      telegram.updates,
      `{"update_id":2,"callback_query":{"id":"7",${from},"message":{"message_id":${sent.messageId},${chat},"date":1},"chat_instance":"1","data":"${button}"}}`,
    );
    expect((yield* telegram.next("answerCallbackQuery")).body).toContain("You chose “Keep it”.");
    expect((yield* orders).at(-1)).toMatchObject({
      order: "answer",
      input: { runId, requestId: "request-1", answer: { kind: "choose", index: 0 } },
    });

    for (const name of (yield* fs.readDirectory(folder)).filter((one) => one.includes("sqlite"))) {
      const bytes = yield* fs.readFile(path.join(folder, name));
      expect(Buffer.from(bytes).includes(secret), name).toBe(false);
    }
    yield* page.disconnectTelegram({});
    expect(yield* fs.exists(keyFile)).toBe(false);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
