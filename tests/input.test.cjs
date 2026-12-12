const test = require("node:test");
const assert = require("node:assert/strict");
const Input = require("../input.js");

test("countdown movement presses are buffered through key release", () => {
  const buffer = Input.createCountdownBuffer();

  assert.equal(buffer.press("left", "KeyJ"), true);
  assert.equal(buffer.release("KeyJ"), true);

  assert.deepEqual(buffer.drain(), {
    events: [
      { type: "down", action: "left", code: "KeyJ" },
      { type: "up", action: "left", code: "KeyJ" },
    ],
    held: [],
  });
});

test("the buffer retains keys still held when the countdown ends", () => {
  const buffer = Input.createCountdownBuffer();

  buffer.press("left", "KeyJ");
  buffer.press("right", "KeyL");
  buffer.release("KeyJ");

  assert.deepEqual(buffer.drain(), {
    events: [
      { type: "down", action: "left", code: "KeyJ" },
      { type: "down", action: "right", code: "KeyL" },
      { type: "up", action: "left", code: "KeyJ" },
    ],
    held: [{ code: "KeyL", action: "right", order: 2 }],
  });
});

test("only movement actions are buffered and reset clears pending input", () => {
  const buffer = Input.createCountdownBuffer();

  assert.equal(buffer.press("rotateCW", "KeyI"), false);
  buffer.press("softDrop", "KeyK");
  buffer.clear();

  assert.deepEqual(buffer.drain(), { events: [], held: [] });
});
