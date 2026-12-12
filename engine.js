(function exposeEngine(root, factory) {
  const engine = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = engine;
  }
  root.TetrisEngine = engine;
})(typeof globalThis === "undefined" ? this : globalThis, function createEngine() {
  "use strict";

  const WIDTH = 10;
  const VISIBLE_HEIGHT = 20;
  const SPAWN_Y = -2;
  const BASE_GRAVITY_CELLS_PER_SECOND = 2;
  const LOCK_DELAY_MS = 500;
  const MAX_LOCK_RESETS = 15;
  const PRNG_VERSION = "mulberry32-v1";

  const COLORS = {
    I: "#42d9e8",
    J: "#4378f5",
    L: "#fa9a38",
    O: "#f7d448",
    S: "#70d36b",
    T: "#b466ed",
    Z: "#f05562",
  };

  const PIECE_TYPES = ["I", "J", "L", "O", "S", "T", "Z"];

  const PIECES = {
    I: { pivot: { x: 1.5, y: 1.5 }, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
    J: { pivot: { x: 1, y: 1 }, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
    L: { pivot: { x: 1, y: 1 }, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
    O: { pivot: { x: 1.5, y: 1.5 }, cells: [[1, 1], [2, 1], [1, 2], [2, 2]] },
    S: { pivot: { x: 1, y: 1 }, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
    T: { pivot: { x: 1, y: 1 }, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
    Z: { pivot: { x: 1, y: 1 }, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  };

  function rotateCellClockwise([x, y], pivot) {
    const dx = x - pivot.x;
    const dy = y - pivot.y;
    return [pivot.x - dy, pivot.y + dx];
  }

  const ROTATIONS = Object.fromEntries(
    PIECE_TYPES.map((type) => {
      const base = PIECES[type];
      const rotations = [base.cells];
      for (let state = 1; state < 4; state += 1) {
        rotations.push(rotations[state - 1].map((cell) => rotateCellClockwise(cell, base.pivot)));
      }
      return [type, rotations];
    }),
  );

  const JLSZ_T_KICKS = {
    "0>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "1>0": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    "1>2": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    "2>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "2>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    "3>2": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "3>0": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "0>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  };

  // TETR.IO SRS+ I kicks: use the right-side SRS tables and mirror the
  // corresponding tables across the y-axis for the left-side transitions.
  const I_CLOCKWISE_KICKS = {
    "0>1": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    "1>2": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
    "2>3": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    "3>0": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  };

  function mirrorKickSet(kicks) {
    return kicks.map(([x, y]) => [-x, y]);
  }

  const I_KICKS = {
    ...I_CLOCKWISE_KICKS,
    "0>3": mirrorKickSet(I_CLOCKWISE_KICKS["0>1"]),
    "3>2": mirrorKickSet(I_CLOCKWISE_KICKS["1>2"]),
    "2>1": mirrorKickSet(I_CLOCKWISE_KICKS["2>3"]),
    "1>0": mirrorKickSet(I_CLOCKWISE_KICKS["3>0"]),
  };

  // Coordinates are in screen space (positive y is down). The order is the
  // TETR.IO wiki's KICK 0–5 sequence for the four 180-degree transitions.
  const KICKS_180 = {
    "0>2": [[0, 0], [0, -1], [1, -1], [-1, -1], [1, 0], [-1, 0]],
    "2>0": [[0, 0], [0, 1], [-1, 1], [1, 1], [-1, 0], [1, 0]],
    "1>3": [[0, 0], [1, 0], [1, -2], [1, -1], [0, -2], [0, -1]],
    "3>1": [[0, 0], [-1, 0], [-1, -2], [-1, -1], [0, -2], [0, -1]],
  };

  function createRandom(seed) {
    let state = seed >>> 0;
    return function random() {
      state = (state + 0x6d2b79f5) >>> 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createBag(random) {
    const bag = PIECE_TYPES.slice();
    for (let index = bag.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      [bag[index], bag[swapIndex]] = [bag[swapIndex], bag[index]];
    }
    return bag;
  }

  function makePiece(type) {
    return {
      type,
      rotation: 0,
      x: 3,
      y: SPAWN_Y,
      lastAction: "spawn",
      lastKickIndex: 0,
      lockAt: null,
      lockResets: 0,
      gravityCarry: 0,
    };
  }

  function createGame(seed, deferFirstPiece = false) {
    const normalizedSeed = Number(seed) >>> 0;
    const game = {
      seed: normalizedSeed,
      prngVersion: PRNG_VERSION,
      random: createRandom(normalizedSeed),
      board: new Map(),
      queue: [],
      generatedPieces: [],
      spawnedPieces: [],
      active: null,
      held: null,
      holdUsed: false,
      lines: 0,
      status: "playing",
      lockCount: 0,
      lastLock: null,
    };
    fillQueue(game, 14);
    if (!deferFirstPiece) spawnNext(game);
    return game;
  }

  function spawnFirstPiece(game) {
    if (!game || game.active || game.status !== "playing") return false;
    return spawnNext(game);
  }

  function fillQueue(game, minimumLength) {
    while (game.queue.length < minimumLength) {
      const bag = createBag(game.random);
      game.queue.push(...bag);
      game.generatedPieces.push(...bag);
    }
  }

  function spawnNext(game) {
    fillQueue(game, 6);
    const type = game.queue.shift();
    game.active = makePiece(type);
    game.spawnedPieces.push(type);
    game.holdUsed = false;
    if (collides(game, game.active)) {
      game.status = "topout";
      game.active = null;
      return false;
    }
    return true;
  }

  function cellsFor(piece, x = piece.x, y = piece.y, rotation = piece.rotation) {
    return ROTATIONS[piece.type][rotation].map(([cellX, cellY]) => ({
      x: x + cellX,
      y: y + cellY,
    }));
  }

  function rowHasCell(game, x, y) {
    const row = game.board.get(y);
    return Boolean(row && row[x]);
  }

  function collides(game, piece, x = piece.x, y = piece.y, rotation = piece.rotation) {
    return cellsFor(piece, x, y, rotation).some((cell) => (
      cell.x < 0
      || cell.x >= WIDTH
      || cell.y >= VISIBLE_HEIGHT
      || rowHasCell(game, cell.x, cell.y)
    ));
  }

  function isGrounded(game) {
    return Boolean(game.active && collides(game, game.active, game.active.x, game.active.y + 1));
  }

  function setLockAfterAction(game, wasGrounded, now) {
    const piece = game.active;
    if (!piece) return;
    const grounded = isGrounded(game);
    if (wasGrounded && piece.lockResets < MAX_LOCK_RESETS) {
      piece.lockResets += 1;
      piece.lockAt = grounded ? now : null;
    } else if (!grounded) {
      piece.lockAt = null;
    } else if (piece.lockAt === null) {
      piece.lockAt = now;
    }
  }

  function move(game, dx, dy, now, action = "move") {
    if (!game.active || game.status !== "playing") return false;
    const piece = game.active;
    const wasGrounded = isGrounded(game);
    const nextX = piece.x + dx;
    const nextY = piece.y + dy;
    if (collides(game, piece, nextX, nextY)) {
      if (dy > 0 && piece.lockAt === null) piece.lockAt = now;
      return false;
    }
    piece.x = nextX;
    piece.y = nextY;
    if (action === "player") piece.lastAction = "move";
    setLockAfterAction(game, wasGrounded, now);
    return true;
  }

  function moveToWall(game, direction, now) {
    let moved = false;
    while (move(game, direction, 0, now, "player")) moved = true;
    return moved;
  }

  function resumeHeldHorizontalAfterRotation(game, direction, arrMs, repeatAt, now) {
    if (!game.active || game.status !== "playing") return repeatAt;
    if (Number(arrMs) === 0 && repeatAt === Number.POSITIVE_INFINITY) {
      moveToWall(game, direction, now);
    }
    return repeatAt;
  }

  function kickTests(pieceType, from, to, isHalfTurn) {
    if (isHalfTurn) return KICKS_180[`${from}>${to}`] || [[0, 0]];
    if (pieceType === "O") return [[0, 0]];
    const table = pieceType === "I" ? I_KICKS : JLSZ_T_KICKS;
    return table[`${from}>${to}`] || [[0, 0]];
  }

  function rotate(game, direction, now) {
    if (!game.active || game.status !== "playing") return false;
    const piece = game.active;
    const from = piece.rotation;
    const isHalfTurn = Math.abs(direction) === 2;
    const to = (from + direction + 4) % 4;
    const wasGrounded = isGrounded(game);
    const tests = kickTests(piece.type, from, to, isHalfTurn);

    for (let index = 0; index < tests.length; index += 1) {
      const [dx, dy] = tests[index];
      if (!collides(game, piece, piece.x + dx, piece.y + dy, to)) {
        piece.x += dx;
        piece.y += dy;
        piece.rotation = to;
        piece.lastAction = "rotate";
        piece.lastKickIndex = index;
        setLockAfterAction(game, wasGrounded, now);
        return true;
      }
    }
    return false;
  }

  function pivotCell(piece) {
    const pivot = PIECES[piece.type].pivot;
    return {
      x: piece.x + pivot.x,
      y: piece.y + pivot.y,
    };
  }

  function isOccupiedForSpin(game, x, y) {
    if (x < 0 || x >= WIDTH || y >= VISIBLE_HEIGHT) return true;
    return rowHasCell(game, x, y);
  }

  function canMoveUp(game, piece) {
    return collides(game, piece, piece.x, piece.y - 1);
  }

  function classifySpin(game, piece) {
    if (!piece || piece.lastAction !== "rotate") return null;

    const immobile = canMoveUp(game, piece);
    if (piece.type !== "T") {
      return immobile
        ? { type: piece.type, mini: true, label: `${piece.type} ALLSPIN MINI` }
        : null;
    }

    const pivot = pivotCell(piece);
    const corners = [
      [-1, -1], [1, -1], [-1, 1], [1, 1],
    ].map(([dx, dy]) => isOccupiedForSpin(game, pivot.x + dx, pivot.y + dy));
    const occupiedCorners = corners.filter(Boolean).length;
    const frontCornerIndices = {
      0: [0, 1],
      1: [1, 3],
      2: [2, 3],
      3: [0, 2],
    }[piece.rotation];
    const frontCornersFilled = frontCornerIndices.every((index) => corners[index]);

    if (occupiedCorners >= 3) {
      const mini = !frontCornersFilled && piece.lastKickIndex !== 4;
      return {
        type: "T",
        mini,
        label: mini ? "T-SPIN MINI" : "T-SPIN",
      };
    }
    return immobile ? { type: "T", mini: true, label: "T-SPIN MINI" } : null;
  }

  function clearFullRows(game) {
    const completeRows = [];
    for (const [y, row] of game.board.entries()) {
      if (row.every(Boolean)) completeRows.push(y);
    }
    if (!completeRows.length) return 0;

    const cleared = new Set(completeRows);
    const sortedCleared = completeRows.slice().sort((a, b) => a - b);
    const nextBoard = new Map();
    for (const [y, row] of game.board.entries()) {
      if (cleared.has(y)) continue;
      let shift = 0;
      for (const clearedY of sortedCleared) {
        if (clearedY > y) shift += 1;
      }
      nextBoard.set(y + shift, row);
    }
    game.board = nextBoard;
    return completeRows.length;
  }

  function lock(game, now, reason = "lock") {
    if (!game.active || game.status !== "playing") return null;
    const piece = game.active;
    const spin = classifySpin(game, piece);
    const lockedCells = cellsFor(piece);
    const lockedAboveVisible = lockedCells.some((cell) => cell.y < 0);

    for (const { x, y } of lockedCells) {
      if (!game.board.has(y)) game.board.set(y, Array(WIDTH).fill(null));
      game.board.get(y)[x] = piece.type;
    }

    const cleared = clearFullRows(game);
    game.lines += cleared;
    game.lockCount += 1;
    game.lastLock = {
      count: game.lockCount,
      piece: piece.type,
      spin,
      cleared,
      at: now,
      reason,
    };
    game.active = null;

    if (game.lines >= 40) {
      game.status = "complete";
      return game.lastLock;
    }
    if (lockedAboveVisible) {
      game.status = "topout";
      return game.lastLock;
    }
    spawnNext(game);
    return game.lastLock;
  }

  function hardDrop(game, now) {
    if (!game.active || game.status !== "playing") return null;
    while (!collides(game, game.active, game.active.x, game.active.y + 1)) {
      game.active.y += 1;
    }
    return lock(game, now, "hard-drop");
  }

  function sonicDrop(game, now) {
    if (!game.active || game.status !== "playing") return false;
    let moved = false;
    while (!collides(game, game.active, game.active.x, game.active.y + 1)) {
      game.active.y += 1;
      moved = true;
    }
    if (moved) game.active.lastAction = "move";
    if (game.active && isGrounded(game) && game.active.lockAt === null) {
      game.active.lockAt = now;
    }
    return moved;
  }

  function hold(game, now) {
    if (!game.active || game.status !== "playing" || game.holdUsed) return false;
    const currentType = game.active.type;
    const previousHeld = game.held;
    game.held = currentType;
    game.active = null;
    game.holdUsed = true;

    if (previousHeld) {
      game.active = makePiece(previousHeld);
      game.spawnedPieces.push(previousHeld);
      if (collides(game, game.active)) {
        game.status = "topout";
        game.active = null;
        return false;
      }
      return true;
    }

    const spawned = spawnNext(game);
    game.holdUsed = true;
    if (spawned && game.active) game.active.lockAt = null;
    return spawned;
  }

  function tick(game, deltaSeconds, now, softDropFactor = 1) {
    if (!game.active || game.status !== "playing") return null;
    const piece = game.active;
    const factor = Math.max(0.1, Number(softDropFactor) || 1);
    const gravity = BASE_GRAVITY_CELLS_PER_SECOND * factor;
    piece.gravityCarry += deltaSeconds * gravity;

    let steps = Math.floor(piece.gravityCarry);
    piece.gravityCarry -= steps;
    while (steps > 0 && game.active) {
      if (!move(game, 0, 1, now, "gravity")) {
        game.active.gravityCarry = 0;
        if (game.active.lockAt === null) game.active.lockAt = now;
        break;
      }
      steps -= 1;
      if (isGrounded(game) && game.active.lockAt === null) {
        game.active.lockAt = now;
      }
    }

    if (game.active && isGrounded(game)) {
      if (game.active.lockAt === null) game.active.lockAt = now;
      if (now - game.active.lockAt >= LOCK_DELAY_MS) {
        return lock(game, now, "lock-delay");
      }
    } else if (game.active) {
      game.active.lockAt = null;
    }
    return null;
  }

  function nextPieces(game, count = 5) {
    fillQueue(game, count);
    return game.queue.slice(0, count);
  }

  function createSeed() {
    const cryptoSource = typeof crypto !== "undefined" ? crypto : null;
    if (cryptoSource && typeof cryptoSource.getRandomValues === "function") {
      const values = new Uint32Array(1);
      cryptoSource.getRandomValues(values);
      return values[0];
    }
    return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  }

  return {
    BASE_GRAVITY_CELLS_PER_SECOND,
    COLORS,
    HEIGHT: VISIBLE_HEIGHT,
    LOCK_DELAY_MS,
    MAX_LOCK_RESETS,
    PIECE_TYPES,
    PRNG_VERSION,
    WIDTH,
    cellsFor,
    classifySpin,
    collides,
    createGame,
    createRandom,
    createSeed,
    hardDrop,
    hold,
    isGrounded,
    kickTests,
    move,
    moveToWall,
    nextPieces,
    pivotCell,
    rotate,
    rowHasCell,
    resumeHeldHorizontalAfterRotation,
    sonicDrop,
    spawnFirstPiece,
    tick,
  };
});
