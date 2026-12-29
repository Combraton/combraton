// What the page says of the files that the answers of a normal chat changed.
import { dayWords } from "../sidebar/time-words.ts";
import type { AnswerChanges, AnswerFile } from "./chat-files.tsx";
import { isPicture, many } from "./file-words.ts";

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

// "at 09:52" today, and with the day before that.
function timeOf(at: string, now: number): string {
  const time = clock.format(Date.parse(at));
  const day = dayWords(at, now);
  if (day === "Today") return `at ${time}`;
  return day === "Yesterday" ? `yesterday at ${time}` : `on ${day} at ${time}`;
}

/** Which answer changed a file, by the message of the person, or by its own time. */
export const answerWords = (
  { askedAt, endedAt }: Pick<AnswerChanges, "askedAt" | "endedAt">,
  now: number,
): string =>
  askedAt === null
    ? `in the answer that ended ${timeOf(endedAt, now)}`
    : `after your message ${timeOf(askedAt, now)}`;

/** The files of all answers in one list, and the numbers above it. Each file counts once there. */
export function listedOf(answers: readonly AnswerChanges[]) {
  const files = answers.flatMap(({ answerId, files: changed }): AnswerFile[] =>
    changed.map((file) => ({
      ...file,
      // The app says 0 where nobody can count, so there a picture is known only by its name.
      ...(file.added + file.removed === 0 && isPicture(file.path)
        ? { added: null, removed: null }
        : {}),
      id: `${answerId} ${file.path}`,
      answerId,
      // Nobody knows more before its lines are here.
      how: "changed",
      isBeingWritten: false,
    })),
  );
  const sum = (of: (answer: AnswerChanges) => number) =>
    answers.reduce((all, answer) => all + of(answer), 0);
  return {
    files,
    count: new Set(files.map(({ path }) => path)).size,
    unlisted: sum((answer) => answer.count) - files.length,
    added: sum((answer) => answer.added),
    removed: sum((answer) => answer.removed),
  };
}

/** What stands below the list. */
export const belowChatWords = ({
  unlisted,
  isWorking,
}: {
  readonly unlisted: number;
  readonly isWorking: boolean;
}): string =>
  [
    ...(unlisted > 0 ? [`${many(unlisted, "more file")} changed and cannot be listed here.`] : []),
    ...(isWorking ? ["What the agent changes now comes here when it has answered."] : []),
    "Files that git ignores are not listed.",
    "What anybody else changed in the folder while the agent worked is listed too.",
  ].join(" ");
