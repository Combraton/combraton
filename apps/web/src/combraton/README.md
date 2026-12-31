# Our part of the web app

The glue between T3 Code's web app and our screens. The drawing itself, its panels and pages are in
`combraton/web/`, which knows nothing of this app. Most files here say at their top what they do.
Files of T3 Code import from this folder, and each of them has a row in `combraton/docs/SEAMS.md`.

## What starts where

| The person                          | T3 Code's file                                   | Ours                                                    |
| ----------------------------------- | ------------------------------------------------ | ------------------------------------------------------- |
| chooses controls at the message box | `components/chat/ChatComposer.tsx`               | `workflowBox.ts`                                        |
| picks "One agent" or "Workflow"     | `components/ChatView.tsx`                        | `WorkflowStart.tsx`, `startBoxes.ts`, `sendGoal.ts`     |
| writes to the agent of a step       | `components/chat/ChatComposer.tsx`               | `stepBox.ts`, `StepBoxLine.tsx`                         |
| draws a workflow with Send          | `components/chat/ComposerPrimaryActions.tsx`     | `WorkflowFrame.tsx`                                     |
| has no project yet                  | `components/NoProjectsHero.tsx`                  | `OpenProject.tsx`                                       |
| switches between chat and drawing   | `components/chat/ChatHeader.tsx`                 | `ChatDrawingSwitch.tsx`                                 |
| looks at what waits, from a chat    | `components/ChatView.tsx`                        | `ChatTop.tsx`, `ChatPanels.tsx`                         |
| looks at what an answer changed     | `components/chat/TimelineAssistantRows.tsx`      | `AnswerFiles.tsx`, `FilesOfChat.tsx`                    |
| goes from a chat to its project     | `components/chat/ChatHeader.tsx`                 | `projectPage.ts`                                        |
| opens a drawing, work or project    | `routes/_chat.*.tsx`                             | `pages.tsx`                                             |
| opens the chat of a whole workflow  | `routes/_chat.tsx`                               | `WorkflowChatRoute.tsx`                                 |
| looks at all projects               | `components/sidebar/SidebarProjectScopeMenu.tsx` | `AllProjectsButton.tsx`, `allProjects.ts`               |
| looks at all schedules              | `AllProjectsButton.tsx`, and "Scheduled tasks"   | `SchedulesButton.tsx`, `allSchedules.ts`                |
| sees work in the sidebar            | `components/Sidebar.tsx`                         | `SidebarWork.tsx`, `projectRows.ts`, `sideRowParts.tsx` |
| reads or searches a step's chat     | `components/chat/ThreadTimeline.tsx`             | `StepChatLines.tsx`, `FoundLines.tsx`                   |
| reads what a step's agent did       | `components/chat/TimelineWorkEntryRow.tsx`       | `StepWork.tsx`, `openWork.ts`, `smallActions.ts`        |
| goes on from a finished chat        | `components/chat/MessagesTimeline.tsx`           | `ChatEnd.tsx`, `plainChat.ts`                           |
| saves an answer to the memory       | `components/chat/TimelineAssistantRows.tsx`      | `AnswerActions.tsx`                                     |
| looks at archived work              | `components/settings/ArchivedThreadsPanel.tsx`   | `ArchivedWork.tsx`, `archiveWork.ts`                    |
| looks for "Before a run"            | `components/settings/ProjectSettingsPanel.tsx`   | `BeforeARunSettings.tsx`                                |
| sets up Telegram                    | `routes/_chat.settings.telegram.tsx`             | `TelegramSettingsPage.tsx`                              |
| is away when work needs them        | `appInit.tsx`                                    | `waitingNotices*.ts*`, `notice*.ts`                     |
| reads the About page                | `components/settings/SettingsPanels.tsx`         | `AboutCredit.tsx`                                       |
| opens Settings, Maintenance         | `components/settings/SettingsPanels.tsx`         | `OldFoldersSections.tsx`                                |

## Behind the screens

- `host.tsx` hands `combraton/web` what it needs from the app: diffs, the chat of a step, tooltips.
  `WorkflowChat.tsx` reads the chat of a whole workflow for the page, and `askLines.ts` makes its lines.
  `chatsOnScreen.ts` knows that it is on the page, so that no message of the app speaks of it over it.
  `StepChat.tsx` and the `chat*.ts` files are the chat of a step. A long output is not in the chat, so
  `lineReader.ts` reads it from the server when the person searches. `RoundLine.tsx` asks the server where
  a round begins, because a person can write the same words. `ChatPageHead.tsx` is above the chat on its page.
  `AgentQuestion.tsx` shows the question of a step's agent in its chat, or leaves it to T3 Code's own card.
- `GivenNotes.tsx` puts "Given 2 notes from memory" below the message with which a step began. It shows it only where
  the server says that the agent was told exactly these words. `memoryAnswer.ts` reads what an agent looked up itself.
- `LineComments.tsx` draws the changes of a step with the app's own comments on lines. They wait in the draft of
  the step's chat, and go with its next message. `commentDrafts.ts` keeps what is typed and not added yet, and
  `LeftComments.tsx` shows it when its line is gone. `changeLines.ts` is the change as the keyboard goes through it.
- `besideChat.ts` knows what stands beside a chat: the list of what waits, the changed files, or nothing.
  `answerChanges.ts` reads what each answer changed from the app's checkpoints, `changeOfFile.ts` takes one
  file out of such a change, and `folderOf` says whether files of this chat can be opened.
- `editors.ts` gives our screens the app's own list of programs, and says why there is none.
- `runLog/` puts the lines of all chats of a run into one list, with the app's own timeline rows.
  `useLogChats.ts` loads one chat after the other, only those that are looked at.
- `calls.ts` sends our calls over the app's own connection to the server. `allWork.ts` keeps the rows of
  all work of all servers, for the sidebar, the chat header and the messages.
- The chats of a workflow stand under their work. `allWork.ts` and `stepChats.ts` let T3 Code leave
  them out of its recent chats and its messages.
- `englishWords.ts` gives the app our wording of its own sentences: a "chat" and not a "thread".
- `agents.ts` says which agents of this server can work. `CombratonMark.tsx` is our mark.

## Tests

A `.test.ts` runs in Node. A `.browser.test.tsx` runs in a real browser, with a server that the test
speaks for (`liveExample.tsx`, `twoPathsExample.tsx`). The journeys through the built app are in
`combraton/scripts/clicks/`.
