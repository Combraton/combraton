import { detectPastedSecret } from "@combraton-base/client-runtime/secret-request";
import { expect, it } from "vite-plus/test";

// OpenAI writes `T3BlbkFJ` in the middle of its keys. It looks like T3's name and has nothing to do with it.
it.each([
  [
    "a key of a project",
    `sk-proj-${"aB3_".repeat(19).slice(0, 74)}T3BlbkFJ${"cD4-".repeat(19).slice(0, 74)}`,
  ],
  ["an old key", `sk-${"aB3c".repeat(5)}T3BlbkFJ${"dE4f".repeat(5)}`],
])("knows %s of OpenAI", (_, key) => {
  expect(detectPastedSecret(key)?.name).toBe("OPENAI_API_KEY");
});
