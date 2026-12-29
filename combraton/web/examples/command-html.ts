/** The same page for a test, without the mark around each word that keeps a line of a command whole. */
export const commandsPlain = (html: string): string =>
  html.replaceAll(/<span class="inline-block max-w-full">([^<]*)<\/span>/g, "$1");
