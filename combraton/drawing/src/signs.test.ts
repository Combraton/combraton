import { describe, expect, it } from "vite-plus/test";

import { oneLine, showSigns } from "./signs.ts";

describe("showSigns", () => {
  it("shows what moves letters, breaks a line or cannot be seen", () => {
    expect(showSigns("src/\u202Est.exe")).toBe("src/<U+202E>st.exe");
    expect(showSigns("a\nb\tc\u200Bd\u2028")).toBe("a<U+000A>b<U+0009>c<U+200B>d<U+2028>");
  });

  it.each([
    0x00a0, 0x00ad, 0x034f, 0x115f, 0x1160, 0x17b4, 0x180b, 0x180e, 0x2003, 0x200c, 0x200d, 0x202f,
    0x2029, 0x2061, 0x2065, 0x206a, 0x206f, 0x2800, 0x3000, 0x3164, 0xfe0f, 0xffa0, 0xfff9, 0xfffb,
    0x1d173, 0xe0000, 0xe0048, 0xe007f, 0xe0100,
  ])("writes out sign %i where it hides something", (point) => {
    const number = point.toString(16).toUpperCase().padStart(4, "0");
    expect(showSigns(`a${String.fromCodePoint(point)}b`)).toBe(`a<U+${number}>b`);
  });

  it("leaves emoji and scripts that join their letters alone", () => {
    const honest = "❤️ 👩‍💻 1️⃣ 🇮🇳 می‌خواهم क्‍ष हिन्दी";
    expect(showSigns(honest)).toBe(honest);
  });

  it("leaves ordinary names and words alone", () => {
    const plain = "src/a file (1)/Ünïcode-名前.ts";
    expect(showSigns(plain)).toBe(plain);
  });
});

describe("oneLine", () => {
  it("makes all white space and line signs one space", () => {
    expect(oneLine(" one\r\n\ttwo\u0085three\u2029\u000Bfour ")).toBe("one two three four");
  });
});
