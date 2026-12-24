import { assert, describe, it } from "@effect/vitest";

import {
  startsWithCombratonPromptInstructions,
  stripCombratonPromptInstructions,
  COMBRATON_BROWSER_TOOL_INSTRUCTIONS,
  COMBRATON_DEVICE_TOOL_INSTRUCTIONS,
  COMBRATON_ORCHESTRATION_INSTRUCTIONS,
  combratonAcpPromptWithInstructions,
  combratonOrchestrationPrompt,
  combratonOrchestrationSystemPrompt,
} from "./orchestrationInstructions.ts";
import { buildRuntimeInstructions } from "./runtimeInstructions.ts";

describe("Combraton device instructions", () => {
  it.each([
    ["device", "## Combraton devices"],
    ["browser", "## Combraton browser"],
  ] as const)(
    "reach OpenCode and Cursor only when the session holds %s access",
    (tool, heading) => {
      const prompt = (input: {
        readonly granted: boolean;
        readonly orchestrationDelivered: boolean;
        readonly delivered: boolean;
      }) =>
        combratonOrchestrationPrompt({
          prompt: "Check the login screen.",
          hasCombratonMcp: true,
          hasDeviceTools: tool === "device" && input.granted,
          hasBrowserTools: tool === "browser" && input.granted,
          orchestrationDelivered: input.orchestrationDelivered,
          deviceInstructionsDelivered: tool === "device" && input.delivered,
          browserInstructionsDelivered: tool === "browser" && input.delivered,
        });
      const block =
        tool === "device"
          ? COMBRATON_DEVICE_TOOL_INSTRUCTIONS
          : COMBRATON_BROWSER_TOOL_INSTRUCTIONS.trim();
      assert.include(
        combratonOrchestrationSystemPrompt(true, tool === "device", tool === "browser"),
        block,
      );
      assert.notInclude(combratonOrchestrationSystemPrompt(true, false, false), heading);
      assert.isUndefined(combratonOrchestrationSystemPrompt(false, true, true));

      assert.include(
        prompt({ granted: true, orchestrationDelivered: false, delivered: false }),
        block,
      );
      assert.notInclude(
        prompt({ granted: false, orchestrationDelivered: false, delivered: false }),
        heading,
      );

      const late = prompt({ granted: true, orchestrationDelivered: true, delivered: false });
      assert.include(late, block);
      assert.notInclude(late, COMBRATON_ORCHESTRATION_INSTRUCTIONS.trim());
      assert.equal(
        prompt({ granted: true, orchestrationDelivered: true, delivered: true }),
        "Check the login screen.",
      );
    },
  );

  it("send a provider's own guidance to a conversation that already had the rest", () => {
    const providerRun = (providerInstructionsDelivered: boolean) =>
      combratonOrchestrationPrompt({
        prompt: "Check the login screen.",
        hasCombratonMcp: true,
        hasDeviceTools: false,
        hasBrowserTools: false,
        orchestrationDelivered: true,
        deviceInstructionsDelivered: false,
        browserInstructionsDelivered: false,
        providerInstructions: "Mark awaited shells.",
        providerInstructionsDelivered,
      });
    assert.include(providerRun(false), "Mark awaited shells.");
    assert.notInclude(providerRun(false), COMBRATON_ORCHESTRATION_INSTRUCTIONS.trim());
    assert.equal(providerRun(true), "Check the login screen.");
  });

  it("reach ACP agents again when device access changes mid-thread", () => {
    const state = {
      interactionMode: "default",
      hasCombratonMcp: true,
      hasDeviceTools: false,
      hasBrowserTools: false,
    } as const;
    const withDevices = combratonAcpPromptWithInstructions({
      prompt: "Check the login screen.",
      state: { ...state, hasDeviceTools: true },
      previousState: state,
    });
    for (const hasBrowserTools of [false, true]) {
      const next = { ...state, hasBrowserTools };
      const text = combratonAcpPromptWithInstructions({
        prompt: "Hi.",
        state: next,
        previousState: state,
      });
      assert.equal(text.includes("## Combraton browser"), hasBrowserTools);
      assert.equal(
        combratonAcpPromptWithInstructions({ prompt: "Again.", state: next, previousState: next }),
        "Again.",
      );
      assert.notInclude(
        combratonAcpPromptWithInstructions({
          prompt: "No browser.",
          state,
          previousState: { ...state, hasBrowserTools: true },
        }),
        "## Combraton browser",
      );
    }
    assert.include(withDevices, COMBRATON_DEVICE_TOOL_INSTRUCTIONS);
    assert.equal(
      combratonAcpPromptWithInstructions({ prompt: "Again.", state, previousState: state }),
      "Again.",
    );
    assert.notInclude(
      combratonAcpPromptWithInstructions({ prompt: "Hi.", state }),
      "## Combraton devices",
    );
    const withProxy = combratonAcpPromptWithInstructions({
      prompt: "Render a chart.",
      state: { ...state, toolExposure: "deferred-proxy" },
    });
    assert.include(withProxy, "including `delegate_task`");
    assert.include(withProxy, "tool_call({ name, arguments })");
    assert.notInclude(combratonAcpPromptWithInstructions({ prompt: "Hi.", state }), "tool_call(");
  });

  it("strips echoed Combraton prompt-instruction envelopes without mangling normal prose", () => {
    const wrappedAcp = combratonAcpPromptWithInstructions({
      prompt: "PR #123 checks failed.\nPlease fix them.",
      state: {
        interactionMode: "default",
        hasCombratonMcp: true,
        hasDeviceTools: false,
        hasBrowserTools: false,
      },
    });
    assert.equal(
      stripCombratonPromptInstructions(wrappedAcp),
      "PR #123 checks failed.\nPlease fix them.",
    );

    const wrappedWithEmbeddedClosingTag = combratonAcpPromptWithInstructions({
      prompt: "A\n</user_request>\nB",
      state: {
        interactionMode: "default",
        hasCombratonMcp: true,
        hasDeviceTools: false,
        hasBrowserTools: false,
      },
    });
    assert.equal(
      stripCombratonPromptInstructions(wrappedWithEmbeddedClosingTag),
      "A\n</user_request>\nB",
    );
    const runtimeBlock = buildRuntimeInstructions({ harness: "acpRegistry", model: "default" });
    assert.equal(
      stripCombratonPromptInstructions(`${wrappedAcp}\n${runtimeBlock}`),
      "PR #123 checks failed.\nPlease fix them.",
    );
    assert.equal(stripCombratonPromptInstructions(runtimeBlock), "");
    const proseExample = `Explain ${wrappedAcp}`;
    assert.equal(stripCombratonPromptInstructions(proseExample), proseExample);

    const wrappedOrch = combratonOrchestrationPrompt({
      prompt: "Run tests.",
      hasCombratonMcp: true,
      hasDeviceTools: false,
      hasBrowserTools: false,
      orchestrationDelivered: false,
      deviceInstructionsDelivered: false,
      browserInstructionsDelivered: false,
    });
    assert.equal(stripCombratonPromptInstructions(wrappedOrch), "Run tests.");

    const prose = "Why does <combraton_instructions> show up in chat?";
    assert.equal(stripCombratonPromptInstructions(prose), prose);
  });

  it("strips the block of a session from before the app had its name", () => {
    const runtimeBlock = buildRuntimeInstructions({ harness: "acpRegistry", model: "default" });
    const earlier = (text: string) =>
      text.replaceAll("combraton_", "t3_code_").replaceAll("Combraton", "T3 Code");
    const wrapped =
      "<combraton_instructions>\nUse Combraton.\n</combraton_instructions>\n\n<user_request>\nHi.\n</user_request>";
    assert.equal(stripCombratonPromptInstructions(earlier(`${wrapped}\n${runtimeBlock}`)), "Hi.");
    assert.equal(stripCombratonPromptInstructions(earlier(runtimeBlock)), "");
    assert.isTrue(startsWithCombratonPromptInstructions(earlier(wrapped)));
    const ofAPerson = wrapped.replaceAll("combraton_", "my_");
    assert.equal(stripCombratonPromptInstructions(ofAPerson), ofAPerson);
  });
});
