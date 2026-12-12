const test = require("node:test");
const assert = require("node:assert/strict");
const Persistence = require("../persistence.js");

const ACTIONS = [{ id: "left" }, { id: "right" }, { id: "reset" }];
const DEFAULT_SETTINGS = { dasMs: 85, arrMs: 0, dcdMs: 0, sdf: "infinite" };
const DEFAULT_BINDINGS = { left: ["KeyJ"], right: ["KeyL"], reset: ["KeyR"] };
const KEYS = { settings: "settings", personalBest: "pb" };

function createPersistence(records = {}) {
  global.localStorage = {
    getItem(key) {
      return Object.hasOwn(records, key) ? records[key] : null;
    },
    setItem(key, value) {
      records[key] = value;
    },
  };
  return Persistence.create({ keys: KEYS, actions: ACTIONS, defaultSettings: DEFAULT_SETTINGS, defaultBindings: DEFAULT_BINDINGS });
}

test("preferences load valid fields, default invalid values, and remove duplicate bindings", () => {
  const persistence = createPersistence({
    settings: JSON.stringify({
      schemaVersion: 1,
      values: { dasMs: 120, arrMs: -1, dcdMs: 30, sdf: 2.5 },
      keybindings: { left: ["KeyA", "KeyA"], right: ["KeyA", "KeyL"], reset: ["KeyR"] },
    }),
  });

  assert.deepEqual(persistence.loadPreferences(), {
    settings: { dasMs: 120, arrMs: 0, dcdMs: 30, sdf: 2.5 },
    keybindings: { left: ["KeyA"], right: ["KeyL"], reset: ["KeyR"] },
  });
});

test("unsupported preference schemas fall back to defaults", () => {
  const persistence = createPersistence({
    settings: JSON.stringify({ schemaVersion: 2, values: { dasMs: 5 }, keybindings: { left: ["KeyQ"] } }),
  });

  assert.deepEqual(persistence.loadPreferences(), {
    settings: DEFAULT_SETTINGS,
    keybindings: DEFAULT_BINDINGS,
  });
});

test("settings and PB records are saved with their schemas and PB records are validated on load", () => {
  const persistence = createPersistence();
  const run = { schemaVersion: 1, timeMs: 1234, inputHistory: "[]" };

  assert.equal(persistence.savePreferences(DEFAULT_SETTINGS, DEFAULT_BINDINGS), true);
  assert.deepEqual(JSON.parse(localStorage.getItem(KEYS.settings)), {
    schemaVersion: 1,
    values: DEFAULT_SETTINGS,
    keybindings: DEFAULT_BINDINGS,
  });
  assert.equal(persistence.savePersonalBest(run), true);
  assert.deepEqual(persistence.loadPersonalBest(), run);
});
