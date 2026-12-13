import test from "node:test";
import assert from "node:assert/strict";
import { project } from "../lib/layout.ts";
test("Reposition a bubble after browser zoom and a responsive width change", () => {
  const initial = { x: 200, y: 5600, w: 800, h: 3200 };
  const small = { x: 40, y: 2560, w: 400, h: 1600 };
  const b = { x: 400, y: 6400, w: 240, h: 110 };
  const resized = project(b, initial, small);
  assert.deepEqual(resized, { x: 140, y: 2960, w: 120, h: 55 });
  assert.deepEqual(project(resized, small, initial), b);
});
test("An image shifted by lazy loading keeps its dialogue at the same offset", () => {
  const frame = { x: 10, y: 5000, w: 720, h: 2800 };
  assert.equal(
    project({ x: 200, y: 5555, w: 160, h: 50 }, frame, { ...frame, y: 6060 }).y,
    6615,
  );
});
