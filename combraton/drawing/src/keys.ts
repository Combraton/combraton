// Our own keys, in one table: the app's list of shortcuts, its settings, the pages that hear them and
// the window "Keyboard" are all made from it.

/**
 * What has to be on the screen for a key to work, by the name that the app's shortcuts use for it:
 * any page of ours, a drawing, or a drawing that can be changed.
 */
export type KeyPlace = "workflowPageOpen" | "drawingOpen" | "drawingEditable";

/** The name of each key of ours, in the order of the list. The app's settings show it as words. */
export const keyNames = [
  "navigation.needsYou",
  "navigation.memory",
  "navigation.templates",
  "navigation.newChat",
  "navigation.chatOrDrawing",
  "navigation.project",
  "navigation.projects",
  "sidebar.search",
  "appearance.lightOrDark",
  "navigation.keyboard",
  "drawing.fit",
  "drawing.zoomIn",
  "drawing.zoomOut",
  "drawing.branch",
  "drawing.addAgent",
  "drawing.addReviewLoop",
  "drawing.addCheck",
  "drawing.connect",
  "drawing.removeStep",
  "drawing.run",
] as const;

/** The name of one of our keys. */
export type KeyName = (typeof keyNames)[number];

/** What one of our keys does, where, and which keys do it before the person changes them. */
export interface OwnKey {
  readonly does: string;
  readonly place: KeyPlace;
  /** As the app writes shortcuts. "mod" is Cmd on a Mac and Ctrl elsewhere. */
  readonly keys: readonly string[];
}

const onPage = (does: string, ...keys: readonly string[]): OwnKey => ({
  does,
  place: "workflowPageOpen",
  keys,
});
const onDrawing = (does: string, ...keys: readonly string[]): OwnKey => ({
  does,
  place: "drawingOpen",
  keys,
});
const onDraft = (does: string, ...keys: readonly string[]): OwnKey => ({
  does,
  place: "drawingEditable",
  keys,
});

/** Our keys. A sign that some keyboards type with Shift stands here with it too. */
export const ownKeys: Readonly<Record<KeyName, OwnKey>> = {
  "navigation.needsYou": onPage("Needs you", "n"),
  "navigation.memory": onPage("Project memory", "m"),
  "navigation.templates": onPage("Templates", "t"),
  "navigation.newChat": onPage("New chat", "o"),
  "navigation.chatOrDrawing": onPage("From the drawing to its chat", "v"),
  "navigation.project": onPage("This project", "p"),
  "navigation.projects": onPage("All projects", "g"),
  "sidebar.search": onPage("Search the chats", "/", "shift+/"),
  "appearance.lightOrDark": onPage("Light or dark", "d"),
  "navigation.keyboard": onPage("This list", "shift+?", "?"),
  "drawing.fit": onDrawing("Fit the drawing", "f"),
  "drawing.zoomIn": onDrawing("Zoom in", "+", "shift++", "="),
  "drawing.zoomOut": onDrawing("Zoom out", "-"),
  "drawing.branch": onDrawing("Branch from the selected step, after a run", "b"),
  "drawing.addAgent": onDraft("Add an agent", "a"),
  "drawing.addReviewLoop": onDraft("Add a review loop", "l"),
  "drawing.addCheck": onDraft("Add a check", "k"),
  "drawing.connect": onDraft("Connect from the selected card", "c"),
  "drawing.removeStep": onDraft("Remove the card that has the keyboard", "delete", "backspace"),
  "drawing.run": onDraft("Run the drawing", "mod+enter"),
};
