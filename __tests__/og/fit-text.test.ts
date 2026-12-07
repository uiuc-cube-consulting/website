import { fitText } from "@/lib/og/card";

describe("fitText", () => {
  test("short copy is unchanged", () => {
    expect(fitText("Join the team.", 48)).toBe("Join the team.");
  });

  test("prefers ending at a full sentence", () => {
    expect(fitText("First sentence is here. Second one runs on and on.", 40)).toBe("First sentence is here.");
  });

  test("otherwise cuts at a word with an ellipsis", () => {
    expect(fitText("one two three four five six seven", 20)).toBe("one two three four…");
  });
});
