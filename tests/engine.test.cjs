const test = require("node:test");
const assert = require("node:assert/strict");
const Engine = require("../engine.js");

test("seeded seven-bag sequences are repeatable and contain each piece once per bag", () => {
  const first = Engine.createGame(0x12345678);
  const second = Engine.createGame(0x12345678);
  assert.deepEqual(first.generatedPieces, second.generatedPieces);

  for (let offset = 0; offset < 14; offset += 7) {
    assert.deepEqual(
      first.generatedPieces.slice(offset, offset + 7).slice().sort(),
      Engine.PIECE_TYPES.slice().sort(),
    );
  }
});

test("a deferred run previews its first piece before spawning it", () => {
  const game = Engine.createGame(0x87654321, true);
  const firstInQueue = Engine.nextPieces(game, 5)[0];

  assert.equal(game.active, null);
  assert.equal(game.spawnedPieces.length, 0);
  assert.equal(Engine.spawnFirstPiece(game), true);
  assert.equal(game.active.type, firstInQueue);
  assert.equal(game.spawnedPieces[0], firstInQueue);
});

test("piece rotations preserve four minos and return to the spawn shape after four turns", () => {
  for (const type of Engine.PIECE_TYPES) {
    const piece = { type, x: 0, y: 0, rotation: 0 };
    const original = Engine.cellsFor(piece).map(({ x, y }) => `${x},${y}`).sort();
    for (let turn = 0; turn < 4; turn += 1) {
      piece.rotation = (piece.rotation + 1) % 4;
      assert.equal(Engine.cellsFor(piece).length, 4);
    }
    assert.deepEqual(Engine.cellsFor(piece).map(({ x, y }) => `${x},${y}`).sort(), original);
  }
});

test("TETR.IO 180 kick tests follow the documented order", () => {
  assert.deepEqual(Engine.kickTests("T", 0, 2, true), [
    [0, 0], [0, -1], [1, -1], [-1, -1], [1, 0], [-1, 0],
  ]);
  assert.deepEqual(Engine.kickTests("T", 1, 3, true), [
    [0, 0], [1, 0], [1, -2], [1, -1], [0, -2], [0, -1],
  ]);
});

test("SRS+ I-piece left-side tests mirror the right-side tests", () => {
  const right = Engine.kickTests("I", 0, 1, false);
  const left = Engine.kickTests("I", 0, 3, false);
  assert.deepEqual(left, right.map(([x, y]) => [-x, y]));
});

test("a blocked T rotation applies the next valid SRS wall-kick test", () => {
  const game = Engine.createGame(4);
  game.board.set(7, ["J", "J", null, null, null, null, null, null, null, null]);
  game.active = { type: "T", x: 0, y: 5, rotation: 0, lastAction: "move", lastKickIndex: 0, lockAt: null, lockResets: 0, gravityCarry: 0 };

  assert.equal(Engine.rotate(game, 1, 100), true);
  assert.equal(game.active.rotation, 1);
  assert.equal(game.active.lastKickIndex, 2);
  assert.equal(game.active.x, -1);
  assert.equal(game.active.y, 4);
});

test("a held zero-ARR direction resumes after rotation moves a piece off the wall", () => {
  const game = Engine.createGame(7);
  game.active = { type: "L", x: 0, y: 5, rotation: 0, lastAction: "move", lastKickIndex: 0, lockAt: null, lockResets: 0, gravityCarry: 0 };

  assert.equal(Math.min(...Engine.cellsFor(game.active).map((cell) => cell.x)), 0);
  assert.equal(Engine.rotate(game, 1, 100), true);
  assert.equal(Math.min(...Engine.cellsFor(game.active).map((cell) => cell.x)), 1);

  const repeatAt = Engine.resumeHeldHorizontalAfterRotation(game, -1, 0, Number.POSITIVE_INFINITY, 100);
  assert.equal(repeatAt, Number.POSITIVE_INFINITY);
  assert.equal(Math.min(...Engine.cellsFor(game.active).map((cell) => cell.x)), 0);
});

test("T-spin corners distinguish full spins from minis", () => {
  const game = Engine.createGame(13);
  game.active = { type: "T", x: 3, y: 5, rotation: 0, lastAction: "rotate", lastKickIndex: 0, lockAt: null, lockResets: 0, gravityCarry: 0 };
  game.board.set(5, ["J", null, null, "J", null, "J", null, null, null, null]);
  game.board.set(7, [null, null, null, "J", null, null, null, null, null, null]);
  assert.equal(Engine.classifySpin(game, game.active).label, "T-SPIN");

  game.board.set(5, ["J", null, null, "J", null, null, null, null, null, null]);
  game.board.set(7, [null, null, null, "J", null, null, null, null, null, null]);
  assert.equal(Engine.classifySpin(game, game.active).label, "T-SPIN MINI");
});

test("an immobile non-T rotation is detected as an Allspin mini", () => {
  const game = Engine.createGame(17);
  game.active = { type: "Z", x: 3, y: 5, rotation: 0, lastAction: "rotate", lastKickIndex: 0, lockAt: null, lockResets: 0, gravityCarry: 0 };
  game.board.set(4, [null, null, null, "J", "J", "J", null, null, null, null]);
  const result = Engine.classifySpin(game, game.active);
  assert.equal(result.type, "Z");
  assert.equal(result.mini, true);
});

test("ground contact uses the 500 ms lock delay", () => {
  const game = Engine.createGame(19);
  game.active = { type: "O", x: 3, y: 17, rotation: 0, lastAction: "move", lastKickIndex: 0, lockAt: 100, lockResets: 0, gravityCarry: 0 };

  Engine.tick(game, 0, 599);
  assert.equal(game.lockCount, 0);
  Engine.tick(game, 0, 600);
  assert.equal(game.lockCount, 1);
});

test("grounded movement resets lock delay at most 15 times", () => {
  const game = Engine.createGame(23);
  game.active = { type: "O", x: 3, y: 17, rotation: 0, lastAction: "move", lastKickIndex: 0, lockAt: 100, lockResets: 0, gravityCarry: 0 };
  for (let index = 0; index < Engine.MAX_LOCK_RESETS; index += 1) {
    Engine.move(game, index % 2 === 0 ? -1 : 1, 0, 200 + index, "player");
  }
  assert.equal(game.active.lockResets, 15);
  const lastResetAt = game.active.lockAt;
  Engine.move(game, 1, 0, 500, "player");
  assert.equal(game.active.lockAt, lastResetAt);
});

test("base gravity moves a piece down one cell every 500 ms", () => {
  const game = Engine.createGame(29);
  game.active = { type: "T", x: 3, y: 0, rotation: 0, lastAction: "spawn", lastKickIndex: 0, lockAt: null, lockResets: 0, gravityCarry: 0 };

  Engine.tick(game, 0.499, 499);
  assert.equal(game.active.y, 0);
  Engine.tick(game, 0.001, 500);
  assert.equal(game.active.y, 1);
});

test("hard drop clears complete rows and counts each row", () => {
  const game = Engine.createGame(5);
  game.board.set(18, Array(10).fill(null).map((_, index) => index < 8 ? "T" : null));
  game.board.set(19, Array(10).fill(null).map((_, index) => index < 8 ? "J" : null));
  game.active = { type: "O", x: 7, y: 17, rotation: 0, lastAction: "move", lastKickIndex: 0, lockAt: null, lockResets: 0, gravityCarry: 0 };

  const result = Engine.hardDrop(game, 1000);
  assert.equal(result.cleared, 2);
  assert.equal(game.lines, 2);
  assert.equal(game.status, "playing");
  assert.equal(game.board.has(18), false);
  assert.equal(game.board.has(19), false);
});

test("a piece locked above the visible field tops out without truncating existing rows", () => {
  const game = Engine.createGame(9);
  game.board.set(1, [null, null, null, null, "J", "J", null, null, null, null]);
  game.active = { type: "O", x: 3, y: -2, rotation: 0, lastAction: "move", lastKickIndex: 0, lockAt: null, lockResets: 0, gravityCarry: 0 };

  Engine.hardDrop(game, 1000);
  assert.equal(game.status, "topout");
  assert.equal(game.board.get(1)[4], "J");
  assert.equal(game.board.get(0)[4], "O");
});

test("a full 40-line clear completes the run", () => {
  const game = Engine.createGame(11);
  game.lines = 38;
  game.board = new Map([
    [18, Array(10).fill(null).map((_, index) => index < 8 ? "J" : null)],
    [19, Array(10).fill(null).map((_, index) => index < 8 ? "J" : null)],
  ]);
  game.active = { type: "O", x: 7, y: 17, rotation: 0, lastAction: "move", lastKickIndex: 0, lockAt: null, lockResets: 0, gravityCarry: 0 };

  const result = Engine.hardDrop(game, 1000);
  assert.equal(result.cleared, 2);
  assert.equal(game.lines, 40);
  assert.equal(game.status, "complete");
});
