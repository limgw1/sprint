(function exposePersistence(root, factory) {
  const persistence = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = persistence;
  root.GamePersistence = persistence;
})(typeof globalThis === "undefined" ? this : globalThis, function createPersistence() {
  "use strict";

  function create({ keys, actions, defaultSettings, defaultBindings }) {
    function cloneBindings(source) {
      return Object.fromEntries(
        actions.map(({ id }) => [id, Array.isArray(source[id]) ? source[id].slice() : []]),
      );
    }

    function isValidMs(value) {
      return Number.isFinite(value) && value >= 0 && value <= 1000;
    }

    function loadPreferences() {
      let stored = null;
      try {
        stored = JSON.parse(localStorage.getItem(keys.settings));
      } catch {
        // Invalid or unavailable storage falls back to defaults.
      }

      const saved = stored?.schemaVersion === 1 ? stored : {};
      const values = saved.values || {};
      const settings = {
        dasMs: isValidMs(values.dasMs) ? values.dasMs : defaultSettings.dasMs,
        arrMs: isValidMs(values.arrMs) ? values.arrMs : defaultSettings.arrMs,
        dcdMs: isValidMs(values.dcdMs) ? values.dcdMs : defaultSettings.dcdMs,
        sdf: values.sdf === "infinite"
          ? "infinite"
          : Number.isFinite(values.sdf) && values.sdf >= 0.1 && values.sdf <= 41
            ? values.sdf
            : defaultSettings.sdf,
      };
      const keybindings = cloneBindings(defaultBindings);
      if (saved.keybindings && typeof saved.keybindings === "object") {
        const usedCodes = new Set();
        for (const { id } of actions) {
          const codes = saved.keybindings[id];
          if (!Array.isArray(codes)) continue;
          keybindings[id] = codes.filter((code) => (
            typeof code === "string"
            && /^[A-Za-z][A-Za-z0-9]*$/.test(code)
            && !usedCodes.has(code)
            && usedCodes.add(code)
          ));
        }
      }
      return { settings, keybindings };
    }

    function savePreferences(settings, keybindings) {
      try {
        localStorage.setItem(keys.settings, JSON.stringify({
          schemaVersion: 1,
          values: settings,
          keybindings,
        }));
        return true;
      } catch {
        return false;
      }
    }

    function loadPersonalBest() {
      try {
        const stored = JSON.parse(localStorage.getItem(keys.personalBest));
        if (
          stored
          && stored.schemaVersion === 1
          && Number.isFinite(stored.timeMs)
          && stored.timeMs > 0
          && typeof stored.inputHistory === "string"
        ) {
          return stored;
        }
      } catch {
        // A missing or invalid PB should not prevent a run.
      }
      return null;
    }

    function savePersonalBest(record) {
      try {
        localStorage.setItem(keys.personalBest, JSON.stringify(record));
        return true;
      } catch {
        return false;
      }
    }

    return {
      cloneBindings,
      isValidMs,
      loadPersonalBest,
      loadPreferences,
      savePersonalBest,
      savePreferences,
    };
  }

  return { create };
});
