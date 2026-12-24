// Which sentences of a text can stand alone, and which say something else without their neighbours.

const oneSpace = (text: string) => text.replace(/\s+/gu, " ").trim();

// Where a sentence may end: before a capital, or a letter of a script without capitals. A small
// letter, a number, "A)", "II." or a sign such as "-" goes on with what stands before it.
const endSign =
  /(?:(?<![.!?])[.!?]+(?=\s|$)|(?<![。।！])[。।！]+)\s*(?!(?:\p{L}|[IVX]{1,4})[.)])(?=[\p{Lu}\p{Lt}\p{Lo}]|$)/gu;
// "Dr.", "e.g." and "2." end nothing, and neither do three dots, or a short name such as "Insp."
const goesOn =
  /(?:^|[\s(])(?:\S{0,3}|\S*\.\S*|prof|capt|corp|dept|sept|messrs|approx|evtl|inkl|exkl|zzgl|aprox)\.\s*$/iu;
const shortName = /(?:^|[\s(])\p{Lu}\p{L}{0,3}\.\s*$/u;
// After a colon, a question, three dots or a line without an end, all the rest may belong to it.
const opensAll = /[:：?？؟]|(?:\.\.|…)\s|[^.!?。।！\s][^\S\n]*\n\s*(?!\p{Ll}|\s)/u;
const question = /[?？؟]/u;

/** Finds one of these words, also where they stand without spaces, as in Chinese. */
const wordsOf = (words: string, inARow: string) =>
  new RegExp(`(?<![\\p{L}\\p{M}])(?:${words})(?![\\p{L}\\p{M}])|${inARow}`, "iu");

// The words below are of English, German, Spanish, French, Italian, Portuguese, Chinese and Hindi.
// Nobody can tell the sentences of another script apart by them.
const unknownLetters =
  /[^\p{Script=Latin}\p{Script=Han}\p{Script=Devanagari}\p{Script=Common}\p{Script=Inherited}]/u;
// Words that forbid something, or say that it is over.
const no = "not|never|no|nicht|nie|nunca|jamás|jamais|mai|não|नहीं|मत";
const forbids = wordsOf(
  `${no}|none|nothing|nobody|\\p{L}+n['’]ts?|dont|cannot|avoid|forbidden|prohibited|wrong|bad|old|outdated|stop|forget|ignore|kidding|joke|` +
    "niemals|nichts|nein|kein\\p{L}*|verboten|vermeiden?|falsch|alte\\p{L}?|" +
    "nada|ning[uú]n\\p{L}*|prohibid\\p{L}*|evitar?|incorrect\\p{L}*|viej\\p{L}*|" +
    "ne|pas|rien|aucun\\p{L}*|interdit\\p{L}*|non|niente|vietat\\p{L}*|nenhum\\p{L}*|proibid\\p{L}*|" +
    "ना|न|मना|ग़लत|गलत|पुरान\\p{M}*",
  "[不别別勿禁没沒无無错錯旧]",
);
const endsWithNo = new RegExp(`(?:${wordsOf(no, "不要?|不行").source})[\\p{P}\\s]*$`, "iu");
// Words that point at another sentence, as in "Never do these things." and "Never do that."
const points = wordsOf(
  "^[\\p{P}\\s]*(?:what|was)|is what|these|those|following|above|below|things|ideas|(?:do|does|did|done|doing|want) (?:this|that)|(?:this|that) (?:is|was)|(?:this|that)(?=\\s*(?:\\p{P}|$))|" +
    "diesen?|folgend\\p{L}*|solche\\p{L}*|das (?:ist|war|gilt)|" +
    "esto|eso|estas|estos|esas|esos|siguientes?|qué|lo que|" +
    "ces|ceci|cela|ça|suivant\\p{L}*|quest[aei]|seguent[ei]|isso|isto|seguintes?|" +
    "ये|यह|इन|ऐसा|ऐसे|निम्न|क्या",
  "[这這那]|以下|下列|什么|什麼",
);
// In a short sentence or a question these do so too.
const pointsWhenShort = wordsOf(
  "this|that|it|so|them|way|means|circumstances|answer|das|dies|es|fall|antwort|lo|los|las|manera|modo|caso|respuesta|le|cas",
  "它|答案",
);
// "No, ..." and "Except ..." take back something of the sentence before them.
const goesBack = wordsOf(
  "(?:no|nope|nein|नहीं)(?=\\s*\\p{P})|but|except|unless|only|or|aber|außer|nur|oder|pero|excepto|salvo|solo|लेकिन|सिवाय",
  "不(?=[，。！行是对])|但|除|只有",
);
const startsBack = new RegExp(`^(?:${goesBack.source})`, goesBack.flags);

const countWords = (text: string) =>
  text.match(/\p{Script=Han}{1,2}|[\p{L}\p{M}\p{N}'’]+/gu)?.length ?? 0;

/** Whether a sentence speaks about others, before or after it. Then nobody can tell about which. */
const isAboutOthers = (sentence: string) => {
  const words = countWords(sentence);
  const asks = question.test(sentence);
  if (!asks && !forbids.test(sentence)) return words <= 8 && points.test(sentence);
  if (words <= 2 || points.test(sentence) || endsWithNo.test(sentence)) return true;
  return (asks || words <= 5) && pointsWhenShort.test(sentence);
};

/** Whether the text ends inside of quote signs, brackets or struck out words, after what was open before. */
const makeIsInside = () => {
  let [marks, brackets] = [0, 0];
  return (more: string) => {
    for (const [sign] of more.matchAll(/["“”„«»「」『』]|~~|[()（）]/gu)) {
      if (/[(（]/u.test(sign)) brackets += 1;
      else if (/[)）]/u.test(sign)) brackets = Math.max(0, brackets - 1);
      else marks += 1;
    }
    return marks % 2 === 1 || brackets > 0;
  };
};

/** Without the ends that may be none: after a short word with a dot, or inside of quote signs. */
const sureEnds = (text: string, ends: readonly number[]) => {
  const isInside = makeIsInside();
  return ends.filter((end, index) => {
    const inside = isInside(text.slice(ends[index - 1] ?? 0, end));
    const last = text.slice(Math.max(0, end - 40), end);
    return !inside && !goesOn.test(last) && !shortName.test(last);
  });
};

/**
 * A text with single spaces, and the places in it that can be told alone: a sentence, or more where
 * one of them could say the opposite without the others. In doubt that is the whole text.
 */
export const inSentences = (text: string) => {
  const all = Array.from(text.matchAll(endSign), (sign) => sign.index + sign[0].length);
  const isTied =
    unknownLetters.test(text) ||
    [...all, text.length].some((end, index) => isAboutOthers(text.slice(all[index - 1] ?? 0, end)));
  const opens = text.search(opensAll);
  const before = sureEnds(text, all).filter((end) => opens === -1 || end <= opens);
  // "Delete them all. Do you agree? No." A question can be about the sentence before it.
  if (question.test(text.charAt(opens))) before.pop();
  const ends = isTied ? [] : before.filter((end) => !startsBack.test(text.slice(end, end + 20)));
  let whole = "";
  const places = [...ends, text.length].map((end, index) => {
    const sentence = text.slice(ends[index - 1] ?? 0, end);
    const from = whole.length;
    whole += `${oneSpace(sentence)}${/\s$/u.test(sentence) ? " " : ""}`;
    return { from, to: whole.length };
  });
  return { whole, places };
};
