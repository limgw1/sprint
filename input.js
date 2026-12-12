(function exposeGameInput(root, factory) {
  const input = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = input;
  }
  root.GameInput = input;
})(typeof globalThis === "undefined" ? this : globalThis, function createGameInput() {
  "use strict";

  const MOVEMENT_ACTIONS = new Set(["left", "right", "softDrop"]);

  function createCountdownBuffer() {
    const events = [];
    const held = new Map();
    let sequence = 0;

    return {
      press(action, code) {
        if (!MOVEMENT_ACTIONS.has(action) || held.has(code)) return false;
        const order = sequence + 1;
        sequence = order;
        events.push({ type: "down", action, code });
        held.set(code, { action, order });
        return true;
      },

      release(code) {
        const state = held.get(code);
        if (!state) return false;
        events.push({ type: "up", action: state.action, code });
        held.delete(code);
        return true;
      },

      drain() {
        const result = {
          events: events.splice(0),
          held: Array.from(held, ([code, state]) => ({ code, ...state })),
        };
        held.clear();
        sequence = 0;
        return result;
      },

      clear() {
        events.length = 0;
        held.clear();
        sequence = 0;
      },
    };
  }

  return { createCountdownBuffer };
});
