import { describe, expect, it } from "vite-plus/test";

import { oneLine, showSigns } from "./signs.ts";

describe("showSigns", () => {
  it("shows what moves letters, breaks a line or cannot be seen", () => {
    expect(showSigns("src/\u202Est.exe")).toBe("src/<U+202E>st.exe");
    expect(showSigns("a\nb\tc\u200Bd\u2028")).toBe("a<U+000A>b<U+0009>c<U+200B>d<U+2028>");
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
