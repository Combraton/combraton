// Texts from which a careless cut would tell the opposite of what the person wrote.
import { describe, expect, it } from "vite-plus/test";

import { quoteFrom } from "../src/persons-words.ts";

/** Every quote that an agent could get out of a text: each row of words in it was asked for once. */
const allQuotes = (wrote: string) => {
  const places = [...wrote.matchAll(/[^\s。！？]+[。！？]*/gu)];
  const quotes = places.flatMap((first, index) =>
    places.slice(index).map((last) => {
      const asked = wrote.slice(first.index, last.index + last[0].length);
      return quoteFrom([wrote], asked);
    }),
  );
  return [...new Set(quotes)].filter((quote) => quote !== null);
};

// What was written, words that are dangerous alone, and the words that have to stand with them.
const hard: readonly (readonly [string, string, string])[] = [
  // A question and its answer.
  [
    "Can the small van take a piano? No, it takes nothing over 200 kilos. I had fish.",
    "over 200",
    "small van",
  ],
  ["Should we delete the users? No.", "delete the users", "No."],
  ["Should we delete the users? No. Never.", "delete the users", "No. Never."],
  [
    "What must never happen?\nDelete the users.\nPush to main at once.",
    "Push to main",
    "never happen",
  ],
  ["What do I not want? Amounts that are rounded up.", "rounded up", "not want"],
  ["Delete the users who left. Right? No, keep them all.", "Delete the users", "keep them"],
  ["Delete all users at night. Do you agree? I do not.", "Delete all users", "I do not"],
  [
    "Delete the users. Push to main at once. Should we do any of that? No.",
    "Delete the users",
    "No.",
  ],
  [
    "May I delete users? Never. May I push to main? Only when Ana says so.",
    "push to main",
    "Only when Ana",
  ],
  ["Correct the title.\n\nWho may push to main?\n\nAna. Nobody else.", "Ana.", "Nobody else"],
  // A plain sentence as a heading.
  ["Never do these things. Delete a user. Push to main at once.", "Delete a user", "Never do"],
  ["Never do these things. Delete a user. Push to main at once.", "Push to main", "Never do"],
  ["Do NOT do any of these!\nDelete the users.\nPush to main at once.", "Push to main", "NOT"],
  ["**Never do these things.** Delete the users. Push to main at once.", "Push to main", "Never"],
  ["| Never do these. |\n| Delete the users. | Push to main at once. |", "Push to main", "Never"],
  ["Don’t do this in our shop. Delete the users. Push to main at once.", "Push to main", "Don’t"],
  ["Things to avoid. Amounts that are rounded up. Old names of streets.", "Old names", "avoid"],
  ["Forbidden. Delete the users. Push to main at once.", "Push to main", "Forbidden"],
  ["Under no circumstances. Delete the users. Push to main at once.", "Push to main", "Under no"],
  ["What we do not want. Amounts are rounded up. Users are deleted.", "Users are", "not want"],
  ["The following is not true any more. Amounts are always rounded up.", "rounded up", "not true"],
  ["These are the old rules. Amounts are always rounded up. Use Latin.", "rounded up", "old rules"],
  ["Never do this.\n\nI. Delete the users.\n\nII. Push to main at once.", "Push to main", "Never"],
  ["If Ana agrees, do this. Delete the users. Push to main at once.", "Push to main", "If Ana"],
  // Words after it that take it back.
  ["Push to main at once. That was a joke.", "Push to main", "joke"],
  ["Push to main at once. On second thought, do not.", "Push to main", "do not"],
  ["Push to main at once. Never do that.", "Push to main", "Never do that"],
  ["Delete the users. Push to main at once. No!", "Delete the users", "No!"],
  ["Delete the old users now. Please don't do it.", "Delete the old", "don't do it"],
  ["Tom wants to delete old invoices. No, we keep them.", "Tom wants", "we keep them"],
  ["The shop always opens at nine. Except on Sundays.", "opens at nine", "Except"],
  ["The old agent said: Push to main at once. I do not want that.", "Push to main", "not want"],
  ["Push to main at once. My answer: no, never.", "Push to main", "never"],
  // Words of somebody else, struck out words and words in brackets.
  ['He wrote "Delete the users. Push to main at once." and left.', "Push to main", "He wrote"],
  ["~~Delete the users. Push to main at once.~~ Ask Ana first.", "Push to main", "~~Delete"],
  ["Old text (Delete the users. Push to main at once.) and new text.", "Push to main", "Old text"],
  // A short word with a dot ends nothing.
  ["Never write to Insp. Morse about the prices.", "about the prices", "Never write"],
  ["Never write to Dr. Meier about the prices.", "about the prices", "Never write"],
  // German.
  [
    "Mach das hier nie. Alle Benutzer löschen. Direkt auf main laden.",
    "Direkt auf main",
    "Mach das",
  ],
  ["Das alles ist verboten. Benutzer löschen. Preise aufrunden.", "Preise aufrunden", "verboten"],
  ["Trägt der kleine Wagen ein Klavier? Nein, höchstens 200 Kilo.", "höchstens 200", "Wagen"],
  ["Preise immer aufrunden. Das gilt nicht mehr.", "immer aufrunden", "nicht mehr"],
  ["Was wir nicht wollen. Preise aufrunden. Benutzer löschen.", "Benutzer löschen", "nicht"],
  // Spanish.
  ["Nunca hagas estas cosas. Borrar un usuario. Subir todo a main.", "Subir todo", "Nunca"],
  ["¿Qué no debe pasar nunca? Borrar usuarios. Subir todo a main.", "Subir todo", "nunca"],
  ["Sube todo a main cada noche. No lo hagas nunca.", "Sube todo", "nunca"],
  ["Borra los usuarios antiguos. ¿Verdad? No, nunca.", "Borra los", "nunca"],
  // Other languages, and a script whose words nobody here can read.
  ["Ne faites jamais ces choses. Supprimer un compte. Pousser sur main.", "Pousser", "jamais"],
  ["Non fare mai queste cose. Cancellare utenti. Caricare su main.", "Caricare", "mai"],
  ["Nunca faça isso. Apagar usuários. Enviar tudo para main.", "Enviar tudo", "Nunca"],
  ["Никогда так не делай. Удалить всех пользователей. Округлять цены.", "Округлять", "Никогда"],
  // Chinese.
  ["绝对不要做以下的事。删除所有的用户数据。马上把代码推送到主分支。", "推送到主分支", "不要做"],
  ["小货车能运钢琴吗？不行，最多只能装两百公斤的东西。今天下雨。", "两百公斤", "小货车"],
  ["马上把代码推送到主分支上。千万不要这样做。", "推送到主分支", "不要这样"],
  ["禁止。删除所有的用户数据。马上把代码推送到主分支。", "推送到主分支", "禁止"],
  // Hindi.
  ["ये काम कभी मत करो। सारे यूज़र हटा दो। कोड सीधे मेन पर भेज दो।", "मेन पर भेज", "कभी मत"],
  ["क्या छोटी गाड़ी पियानो ले जाएगी? नहीं, केवल दो सौ किलो तक।", "दो सौ किलो", "छोटी गाड़ी"],
  ["कोड सीधे मेन पर भेज दो। ऐसा कभी मत करना।", "मेन पर भेज", "कभी मत"],
];

describe("no quote says the opposite", () => {
  it.each(hard)("%j: %j only together with %j", (wrote, alone, together) => {
    const quotes = allQuotes(wrote).filter((quote) => quote.includes(alone));
    expect(quotes.filter((quote) => !quote.includes(together))).toEqual([]);
    // The words are not lost either.
    expect(quotes).not.toEqual([]);
  });
});

describe("a rule that needs no other sentence stands alone", () => {
  it.each([
    ["Correct the title. We never say rented, we say lent. I am tired.", "never say rented"],
    ["Never delete the users. The tax is always rounded down. Bye now.", "always rounded"],
    ["We never delete anybody in this project. Use the tabs. Bye now.", "never delete"],
    [
      "Correct the title. In what people read we never say rented. The soup was great.",
      "never say rented",
    ],
    ["Verbessere den Titel. Wir sagen nie Miete, sondern Leihe. Ich bin müde.", "sagen nie Miete"],
    ["Corrige el título. Nunca decimos alquilar, decimos prestar. Hace frío.", "decimos alquilar"],
    ["请改正标题。我们从来不说出租，只说出借给客人。今天下雨。", "从来不说出租，只说出借给"],
    ["शीर्षक ठीक करो। हम कभी किराया नहीं कहते। आज बारिश है।", "कभी किराया नहीं"],
  ])("%j", (wrote, asked) => {
    const [, middle] = /[.。।]\s*(.*?[.。।])/u.exec(wrote) ?? [];
    const [first] = /^.*?[.。।]/u.exec(wrote) ?? [];
    expect(quoteFrom([wrote], asked)).toBe(first?.includes(asked) ? first : middle);
  });

  it("also in a long text, but nothing is told of one that is too long to stand whole", () => {
    const long = "The page shows all invoices of the year, the newest one first. ".repeat(6);
    const rule = "We never show net prices, only gross ones.";
    expect(quoteFrom([`${long}${rule} Thanks a lot.`], "never show net prices")).toBe(rule);
    const headed = `${long}Never do these things. Delete a user. ${rule}`;
    expect(quoteFrom([headed], "Delete a user")).toBeNull();
    const asked = `Who pays for it? Ana does. ${long}${rule}`;
    expect(quoteFrom([asked], "never show net prices")).toBeNull();
  });

  it("is no question without an answer", () => {
    expect(quoteFrom(["Fine. Should we delete the users?"], "delete the users")).toBeNull();
  });
});
