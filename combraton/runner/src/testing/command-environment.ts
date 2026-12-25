// oxlint-disable effecttsgo/node-builtin-import -- a plain value for the tests, outside any Effect runtime
import * as NodePath from "node:path";

/** Whether the tests run on Windows, which has another shell, no signals and no file modes. */
export const onWindows = NodePath.sep === "\\";

/**
 * All that the commands of the tests need: `test`, `sh` and their like. On Windows they come with
 * git, wherever that is, so there the tests need the folders of the person who runs them.
 */
export const commandEnvironment = { PATH: onWindows ? process.env.PATH : "/usr/bin:/bin" };
