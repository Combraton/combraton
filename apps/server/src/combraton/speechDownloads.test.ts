import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { it } from "@effect/vitest";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { expect } from "vite-plus/test";
import * as ServerConfig from "../config.ts";
import * as LocalSpeechSynthesis from "../speech/LocalSpeechSynthesis.ts";
import * as SpeechModelStore from "../speech/SpeechModelStore.ts";

/** The addresses on GitHub that the service hands to its store, to download a file or to look for it. */
const addresses: Array<string> = [];
const note = (file: SpeechModelStore.ModelFile) => {
  if (file.url?.startsWith("https://github.com/")) addresses.push(file.url);
};
const store = Layer.succeed(
  SpeechModelStore.SpeechModelStore,
  SpeechModelStore.SpeechModelStore.of({
    isReady: () => Effect.succeed(false),
    installedPath: () => Effect.undefined,
    download: (file) => Effect.sync(() => (note(file), "/unused")),
    link: (files) => Effect.sync(() => (files.forEach(note), [])),
    linkedFrom: () => Effect.undefined,
    remove: () => Effect.void,
  }),
);
const speech = LocalSpeechSynthesis.layer.pipe(
  Layer.provide(store),
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "combraton-downloads-" })),
  Layer.provide(NodeCrypto.layerSecureRandom),
  Layer.provideMerge(NodeServices.layer),
);

// The T3 team builds these files, and the names of its releases must stay as they are. When T3 Code
// takes a newer release, change the numbers here and open both addresses once.
it.effect("downloads the speech library and the voices from the addresses that exist", () =>
  Effect.gen(function* () {
    const service = yield* LocalSpeechSynthesis.LocalSpeechSynthesis;
    yield* service.link("~/models").pipe(Effect.ignore);
    yield* service.download("cosyvoice-3").pipe(Effect.ignore);

    expect(addresses).toContain(
      "https://github.com/pingdotgg/audio.cpp/releases/download/t3-2026.11.30/audio-t3-2026.11.30-lib-macos-arm64-metal.tar.gz",
    );
    expect(addresses).toContain(
      "https://github.com/pingdotgg/audio.cpp/releases/download/t3-2026.11.17/audio-t3-2026.11.17-voice-female-1.wav",
    );
  }).pipe(
    Effect.provide(speech),
    Effect.provideService(HostProcess.Platform, "darwin"),
    Effect.provideService(HostProcess.Architecture, "arm64"),
  ),
);
