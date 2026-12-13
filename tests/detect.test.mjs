import test from "node:test";
import assert from "node:assert/strict";
import { detect, personalize, modelInput } from "../lib/detect.ts";
const read = (...strings) =>
  detect(
    strings.map((text) => ({ text, score: 0.95, h: 26 })),
    ["ko", "ja", "zh", "zh-Hant"],
    "ko",
  );
test("English auto-stop excludes menus, short labels and mixed dialogue", () => {
  assert(read("What are you doing here?", "I want to go home now.").english);
  assert(!read("Home", "Do you know", "next chapter").english);
  assert(
    !read("What are you doing here?", "I want to go home now.", "같이 가자")
      .english,
  );
  assert(!read("OK").english);
});
test("Source scripts", () => {
  for (const [sample, code] of [
    ["다시 만나자", "ko"],
    ["また会おう", "ja"],
    ["我们再见吧", "zh"],
    ["我們再見吧", "zh-Hant"],
  ])
    assert.equal(read(sample).lang, code);
});
test("Longest match, literal glossary characters and exact corrections", async () => {
  const rs = [
    { kind: "name", from: "선", value: "Sun" },
    { kind: "name", from: "선우", value: "Seonwoo" },
    { kind: "name", from: "A+", value: "Ace" },
  ];
  assert.equal(await personalize("선우 A+!", rs, (v) => v), "Seonwoo Ace!");
  assert.equal(
    await personalize(
      "선우",
      [...rs, { kind: "line", from: "선우", value: "Sunny" }],
      (v) => v,
    ),
    "Sunny",
  );
});

test("Keep names intact while restoring Korean questions and Japanese spacing", () => {
  assert.equal(modelInput("ko", "어디가세요"), "어디 가세요?");
  assert.equal(modelInput("ko", "어디까지"), "어디까지");
  assert.equal(modelInput("ja", "明日 会 おう"), "明日会おう");
  assert.equal(modelInput("ja", "Team A"), "Team A");
});
test("Japanese kanji with no kana respect the active Japanese chapter", () => {
  assert.equal(
    detect(
      [{ text: "愛情", score: 0.98, h: 24 }],
      ["ko", "ja", "zh-Hant"],
      "ja",
    ).lang,
    "ja",
  );
});

test("Strong Traditional Chinese markers override a Japanese recognizer", () => {
  assert.equal(
    detect(
      [{ text: "我們再見吧", score: 0.99, h: 22 }],
      ["ja", "zh-Hant"],
      "ja",
    ).lang,
    "zh-Hant",
  );
});
