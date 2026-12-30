// How the server and the page know the chat about a whole workflow, and the person's words in it. It
// imports nothing, because the adapters of the agents ask it too.

/** The id of every chat about a whole workflow begins with this. */
export const ABOUT_A_WORKFLOW = "workflow-chat:";

/**
 * Whether this is the chat about a whole workflow. Its agent reads what others wrote, and that can try to
 * give it orders. So here it can read, answer and propose, whatever the chat is set to.
 */
export const isWorkflowChat = (chatId: string): boolean => chatId.startsWith(ABOUT_A_WORKFLOW);

/**
 * The id that the message with this question has: `first` when it began the chat, and `later` in a chat
 * that was there. The chat's own id is in both, so a question of another chat never counts in this one.
 */
export const messageIdsOf = (chatId: string, questionId: string) => ({
  first: `${chatId}:${questionId}`,
  later: `workflow-question:${chatId}:${questionId}`,
});

/** Whether the message with this id is the question with that one, in whatever chat it stands. */
export const isMessageOf = (messageId: string, questionId: string): boolean =>
  messageId.endsWith(`:${questionId}`);

/** Whether this message began the chat. One from before questions had ids has that of the chat itself. */
export const beganChat = (chatId: string, messageId: string): boolean =>
  messageId === chatId || messageId.startsWith(`${chatId}:`);

// The person's own words stand after this line in the first message.
const beforeWords = "\n\n# What the person writes\n\n";

/** The first message in such a chat: what we tell the agent, and then the person's own words. */
export const withWordsOfPerson = (told: string, words: string): string =>
  `${told}${beforeWords}${words}`;

/** Only the person's words of a message in this chat: the first one begins with ours. */
export const wordsOfPerson = (message: string): string => {
  const at = message.indexOf(beforeWords);
  return at === -1 ? message : message.slice(at + beforeWords.length);
};

const drawingCame = `The drawing of this work is there now. This chat began before it, so read workflow_drawing before you answer.`;

/** The first later words after the drawing came, in a chat that began without one. */
export const withDrawingCame = (words: string): string => withWordsOfPerson(drawingCame, words);

/** Only the person's words of a later message. What they wrote themselves is never cut. */
export const wordsOfLater = (message: string): string =>
  message.startsWith(withDrawingCame("")) ? wordsOfPerson(message) : message;
