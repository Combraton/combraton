/** Our screens and the two things they need: the calls to the server and the app around them. */
export type { AskChat, AskLine, LookedAt, OwnNames } from "./ask/ask-chat.ts";
export {
  type Ask,
  type AskName,
  type Calls,
  CallsContext,
  ConnectedContext,
  useCalls,
  type Watch,
  type WatchName,
} from "./calls.ts";
export {
  type ChatProblem,
  type ChatShow,
  type Host,
  HostContext,
  type OldDraft,
  type LogChat,
  type LogLine,
  type LogProps,
  type ProjectPage,
  type ReadyAgent,
  type TemplatePlace,
  useHost,
  wholeTabs,
  type WorkPlace,
} from "./host.ts";
export type { Editors, NoEditors } from "./editors.ts";
export { needsOf, type OneSchedule } from "./schedule/schedule-rows.ts";
export type { RunsIn } from "./schedule/schedule-words.ts";
export type { LineCommentsProps } from "./line-comments.ts";
export { DayLine, dayOf } from "./log/day-line.tsx";
export { ranWords } from "./log/event-words.ts";
export {
  editInWords,
  endInWords,
  HowItEnded,
  LinesChanged,
  NeverEnded,
} from "./log/how-it-ended.tsx";
export { LogRow } from "./log/log-row.tsx";
export { LinesHeldBack, NoLinesYet } from "./log/missing-lines.tsx";
export { StepRowOfChat } from "./log/step-row.tsx";
export { Who } from "./log/who.tsx";
export { saveToMemory } from "./memory/memory-words.ts";
export { ChatQuestion } from "./needs-you/chat-question.tsx";
export { DrawingIcon } from "./parts/drawing-icon.tsx";
export { KeptUnsaved } from "./parts/kept-unsaved.ts";
export { ProblemNote } from "./parts/problem-note.tsx";
export { type StateLook, StateWord, workLook } from "./parts/state-word.tsx";
export { ViewSwitch } from "./parts/view-switch.tsx";
export { watchUnsaved } from "./parts/warn-before-close.ts";
export { type NameTip, NameTipContext, nameWidth } from "./parts/whole-name.tsx";
export type { ProjectChat } from "./project/project-cards.ts";
export type { OneProject } from "./project/project-lines.ts";
export { asCallError, connectionLost, noServer, outcomeUnknown } from "./problems.ts";
export { EarlierRows } from "./sidebar/earlier-rows.tsx";
export { foundWords } from "./sidebar/found-words.ts";
export {
  type About,
  noticeFor,
  type Seen,
  seenOf,
  stillHolds,
  wordsForMany,
  wordsInApp,
} from "./sidebar/notices.ts";
export { chatInWork } from "./sidebar/chat-in-work.ts";
export {
  canArchive,
  isOver,
  type ListedRow,
  newestFirst,
  shownRows,
  splitRows,
  waitingForYou,
  waitsForPerson,
  workOfChat,
} from "./sidebar/rows.ts";
export {
  FinishedWord,
  SideHeading,
  SideLine,
  sideNameLook,
  sideRowLook,
} from "./sidebar/side-line.tsx";
export { timeWords } from "./sidebar/time-words.ts";
export { WorkItem } from "./sidebar/work-item.tsx";
export { WorkOption } from "./sidebar/work-option.tsx";
export { FolderLine } from "./start/folder-line.tsx";
export { KindChoice, type StartKind } from "./start/kind-choice.tsx";
export { StartHead } from "./start/start-head.tsx";
export { ClosedChatNote, StartedNote } from "./start/started-note.tsx";
export {
  boxNow,
  forgetStart,
  forgetWaiting,
  leaveStart,
  moveStart,
  offerStart,
} from "./start/start-choices.ts";
export { type Start, useStart } from "./start/use-start.ts";
export type { Goal } from "./start/why-not-draw.ts";
export { wordsStayed } from "./start/words-stayed.ts";
export { ChatFailure } from "./step/chat-failure.tsx";
export { ChatReport } from "./step/chat-report.tsx";
export { ChatTools } from "./step/chat-tools.tsx";
export { GivenLine } from "./step/given-line.tsx";
export { LinesFound, type NotSearched } from "./step/lines-found.tsx";
export { type RoundBegins, RoundDivider } from "./step/round-divider.tsx";
export { allWorkStore, notHereYet } from "./use-all-work.ts";
export { LeaveQuestion } from "./template-edit/leave-question.tsx";
export type { Watched, WatchedStore } from "./watched.ts";
export { keepsWords } from "./work/keeps-words.ts";
export { PageLinks } from "./work/page-links.tsx";
export { plainDrawing } from "./work/reading.ts";
export { useKeyboardBack } from "./work/use-keyboard-back.ts";
export { useAnswer } from "./use-answer.ts";
