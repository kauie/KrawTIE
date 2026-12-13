import test from "node:test";
import assert from "node:assert/strict";
import { group, toScreen } from "../lib/geometry.ts";
const line = (text, x, y, w = 90, h = 22, score = 1) => ({
  x,
  y,
  w,
  h,
  text,
  score,
});
test("Group centered Korean lines but keep adjacent bubbles separate", () => {
  const groups = group(
    [line("가자", 40, 40, 50), line("같이", 20, 10), line("여기", 180, 12)],
    "ko",
  );
  assert.deepEqual(groups, [
    { x: 20, y: 10, w: 90, h: 52, score: 1, text: "같이 가자" },
    { x: 180, y: 12, w: 90, h: 22, score: 1, text: "여기" },
  ]);
});
test("Read vertical Japanese columns from right to left", () => {
  const [g] = group(
    [line("行こう", 15, 12, 20, 80), line("明日", 44, 12, 22, 78)],
    "ja",
  );
  assert.equal(g.text, "明日行こう");
});
test("Language and confidence filter", () => {
  const lines = [
    line("Menu", 0, 0),
    line("謝謝", 0, 100),
    line("明天", 0, 180, 54, 18, 0.4),
  ];
  assert.equal(group(lines, "ko").length, 0);
  assert.equal(group(lines, "zh-Hant").length, 1);
  assert.equal(group(lines, "zh", true).length, 3);
});
test("Return to CSS pixels after high DPI capture and manual crop", () => {
  for (const scale of [0.8, 1, 1.25, 1.5, 2]) {
    const box = { x: 20 * scale, y: 40 * scale, w: 60 * scale, h: 30 * scale };
    assert.deepEqual(
      toScreen(
        box,
        { x: 100, y: 200, w: 250, h: 150 },
        250 * scale,
        150 * scale,
      ),
      { x: 120, y: 240, w: 60, h: 30 },
    );
  }
});
