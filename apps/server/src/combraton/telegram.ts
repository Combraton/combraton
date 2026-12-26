import { CombratonServer } from "@combraton/server";
import { BotKeyPlace, KeyPlaceProblem, layer, TelegramCalls } from "@combraton/telegram";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Struct from "effect/Struct";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import { layerDatabase } from "./database.ts";

const keyName = "combraton-telegram-bot-key";

const orProblem = <A>(work: Effect.Effect<A, ServerSecretStore.SecretStoreError>) =>
  work.pipe(
    Effect.tapError((error) => Effect.logError("The key for Telegram was not reached", { error })),
    Effect.mapError(() => new KeyPlaceProblem()),
  );

// The key of the bot lies with the other secrets of the app, in a file that only the person can read.
const layerKeyPlace = Layer.effect(
  BotKeyPlace,
  Effect.map(ServerSecretStore.ServerSecretStore, (secrets) => {
    const read = secrets
      .get(keyName)
      .pipe(
        Effect.map(Option.filter((bytes) => bytes.length > 0)),
        Effect.map(Option.map((bytes) => Redacted.make(new TextDecoder().decode(bytes)))),
        Effect.map(Option.getOrNull),
      );
    return BotKeyPlace.of({
      read: orProblem(read),
      save: flow(
        (key) => secrets.set(keyName, new TextEncoder().encode(Redacted.value(key))),
        orProblem,
      ),
      remove: orProblem(secrets.remove(keyName)),
    });
  }),
);

/** Only what a message may do. The server can also merge, make branches and open pull requests. */
export const layerTelegramCalls = Layer.effect(
  TelegramCalls,
  Effect.map(
    CombratonServer,
    Struct.pick(["watchAllWork", "watchWork", "answer", "continueRun", "endRun", "receipt"]),
  ),
);

/** The four Telegram calls, which stand beside our server. Give it our server and our database. */
export const layerTelegramOver = layer.pipe(
  Layer.provide(layerTelegramCalls),
  Layer.provide(layerKeyPlace),
  Layer.provide(ServerSecretStore.layer),
);

/** The same with our database, as the app uses it. */
export const layerTelegram = layerTelegramOver.pipe(Layer.provide(layerDatabase));
