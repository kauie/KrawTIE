import test from "node:test";
import assert from "node:assert/strict";
import { detect, personalize } from "../lib/detect.ts";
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
