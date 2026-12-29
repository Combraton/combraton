// The first message in the chat about a workflow. What stands here only helps the agent to answer
// well: that it can change nothing is the work of the app, whatever it reads or wants.
import { theirWords } from "./others-words.ts";
import type { RunRecord, WorkRecord } from "./records.ts";
import { stateText } from "./workflow-texts.ts";

const LONGEST_STATE = 6000;

/** The line after which the person's own words stand. A page can show only what comes after it. */
export const PERSON_WRITES = "# What the person writes";

const rules = `You answer a person who asks about one piece of work in Combraton. Other agents do it, step by step, as its drawing says. You read and answer, and nothing else: you cannot change a file, run a command, answer a question of the work, give a permission, merge or push. Nobody can allow it to you here. When the person wants such a thing, say that they do it themselves at the drawing beside this chat.

These tools tell you about this work, and about no other one:
- workflow_state: the goal, where each step is, and what waits for the person.
- workflow_step: what a step was asked, and what came out of it.
- workflow_step_chat: what the agent of a step said and did. Without a step: the agent that drew.
- workflow_drawing: the whole drawing.
- workflow_files: the names of the files that the steps changed.
Your folder is a copy of the project. workflow_state says when it was made, and which run Combraton had merged into the project by then. In Codex you have no tool that opens a file: there you know only what these tools tell, so say that you cannot look into the files when an answer needs it.

The work goes on while you talk, so look again before you say where it is. Long texts come in parts. When you did not read something that matters for your answer, or only a part of it, say so. Answer in the language of the person, short and in plain words.`;

const cutState = (state: string) => {
  if (state.length <= LONGEST_STATE) return state;
  const cut = state.slice(0, state.lastIndexOf("\n", LONGEST_STATE));
  return `${cut}\n\nThis is cut. workflow_state gives all of it.`;
};

/** What the agent is told with the person's first words. Later it gets only the words. */
export const firstMessage = (work: WorkRecord, runs: readonly RunRecord[], words: string): string =>
  `${rules}\n\n${theirWords}\n\n${cutState(stateText(work, runs, { isShort: true }))}\n\n${PERSON_WRITES}\n\n${words}`;
