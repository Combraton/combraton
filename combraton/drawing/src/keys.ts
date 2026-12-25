// Our own keys, in one table: the app's list of shortcuts, its settings, the pages that hear them and
// the window "Keyboard" are all made from it.

/**
 * What has to be on the screen for a key to work, by the name that the app's shortcuts use for it:
 * any page of ours, a drawing, or a drawing that can be changed.
 */
export type KeyPlace = "workflowPageOpen" | "drawingOpen" | "drawingEditable";

/**
 * The name of each key of ours, in the order of the window "Keyboard". The app's settings show it as
 * words.
 */
export const keyNames = [
  "navigation.needsYou",
  "navigation.memory",
  "navigation.templates",
  "navigation.newChat",
  "navigation.chatOrDrawing",
  "sidebar.search",
  "navigation.project",
  "navigation.projects",
  "drawing.fit",
  "drawing.zoomIn",
  "drawing.zoomOut",
  "drawing.addAgent",
  "drawing.addReviewLoop",
  "drawing.addCheck",
  "drawing.connect",
  "drawing.removeStep",
  "drawing.branch",
  "drawing.run",
  "appearance.lightOrDark",
  "navigation.keyboard",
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
  "navigation.chatOrDrawing": onPage("Switch between Chat and Drawing", "v"),
  "navigation.project": onPage("Project (zoom out)", "p"),
  "navigation.projects": onPage("All projects", "g"),
  "sidebar.search": onPage("Search", "/", "shift+/"),
  "appearance.lightOrDark": onPage("Light or dark", "d"),
  "navigation.keyboard": onPage("This list", "shift+?", "?"),
  "drawing.fit": onDrawing("Fit the drawing", "f"),
  "drawing.zoomIn": onDrawing("Zoom in", "+", "shift++", "="),
  "drawing.zoomOut": onDrawing("Zoom out", "-"),
  "drawing.branch": onDrawing("Branch from the selected step", "b"),
  "drawing.addAgent": onDraft("Add an agent (draft)", "a"),
  "drawing.addReviewLoop": onDraft("Add a review loop (draft)", "l"),
  "drawing.addCheck": onDraft("Add a check (draft)", "k"),
  "drawing.connect": onDraft("Connect from the selected card (draft)", "c"),
  "drawing.removeStep": onDraft("Remove the selected step (draft)", "delete", "backspace"),
  "drawing.run": onDraft("Run the drawing", "mod+enter"),
};
