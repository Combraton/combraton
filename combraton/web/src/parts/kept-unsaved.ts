import { warnBeforeClose } from "./warn-before-close.ts";

/**
 * What was typed and not saved yet, by what it belongs to, so that a look elsewhere loses nothing.
 * Whatever is in it holds back a close of the page, so take out what is saved or as it was.
 */
export class KeptUnsaved<Value> extends Map<string, Value> {
  readonly #letGo = new Map<string, () => void>();
  readonly #saves = new Map<string, Promise<void>>();

  /** `place` says where it stands, in the words of the screen. It is taken when the first letter comes. */
  override set(key: string, value: Value, place?: string): this {
    if (!this.#letGo.has(key)) this.#letGo.set(key, warnBeforeClose(place));
    return super.set(key, value);
  }

  override delete(key: string): boolean {
    this.#letGo.get(key)?.();
    this.#letGo.delete(key);
    return super.delete(key);
  }

  /** Sends a save and holds back until it is answered, also when its page is left meanwhile. */
  save<Answer>(key: string, place: string, send: () => Promise<Answer>): Promise<Answer> {
    const sent = send().finally(warnBeforeClose(place));
    const over = () => undefined;
    this.#saves.set(key, sent.then(over, over));
    return sent;
  }

  /** Waits for a save that is on its way: what the server says before that is soon old. */
  async saved(key: string): Promise<void> {
    await this.#saves.get(key);
  }
}
