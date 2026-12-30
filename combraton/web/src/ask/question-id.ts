import * as Hex from "effect/encoding/Hex";

/**
 * A new id for one question, in the form that the server takes. The browser has a call for this, but not
 * on a page that came without https, as from another computer at home.
 */
export function newQuestionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const [version = 0, variant = 0] = [bytes[6], bytes[8]];
  bytes[6] = (version & 0x0f) | 0x40;
  bytes[8] = (variant & 0x3f) | 0x80;
  return Hex.encode(bytes).replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}
