(function exposeSettingsUI(root, factory) {
  const settingsUI = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = settingsUI;
  root.SettingsUI = settingsUI;
})(typeof globalThis === "undefined" ? this : globalThis, function createSettingsUI() {
  "use strict";

  function create(actions, defaultBindings) {
    const elements = {
      arr: document.querySelector("#setting-arr"),
      cancel: document.querySelector("#settings-cancel"),
      close: document.querySelector("#settings-close"),
      das: document.querySelector("#setting-das"),
      dialog: document.querySelector("#settings-dialog"),
      form: document.querySelector("#settings-form"),
      infinite: document.querySelector("#setting-sdf-infinite"),
      keybindingList: document.querySelector("#keybinding-list"),
      message: document.querySelector("#key-capture-message"),
      notice: document.querySelector("#settings-notice"),
      reset: document.querySelector("#reset-keybindings"),
      sdf: document.querySelector("#setting-sdf"),
      sdfUnit: document.querySelector("#sdf-unit"),
      dcd: document.querySelector("#setting-dcd"),
    };
    const list = elements.keybindingList;
    const message = elements.message;
    let bindings = {};
    let capturing = null;
    let saveHandler = () => null;

    function formatKey(code) {
      if (code.startsWith("Key") && code.length === 4) return code.slice(3);
      if (code.startsWith("Digit") && code.length === 6) return code.slice(5);
      if (code.startsWith("Numpad")) return `NUM ${code.slice(6)}`;
      const names = {
        ArrowDown: "↓",
        ArrowLeft: "←",
        ArrowRight: "→",
        ArrowUp: "↑",
        Backspace: "BACK",
        Enter: "ENTER",
        Escape: "ESC",
        Space: "SPACE",
        Tab: "TAB",
      };
      return names[code] || code.replace(/([a-z])([A-Z])/g, "$1 $2").toUpperCase();
    }

    function render() {
      list.replaceChildren();
      for (const action of actions) {
        const row = document.createElement("div");
        row.className = "keybinding-row";
        const name = document.createElement("span");
        name.className = "keybinding-action";
        name.textContent = action.label;
        const keys = document.createElement("span");
        keys.className = "keybinding-keys";

        for (const code of bindings[action.id]) {
          const chip = document.createElement("span");
          chip.className = "key-chip";
          const label = document.createElement("span");
          label.textContent = formatKey(code);
          const remove = document.createElement("button");
          remove.type = "button";
          remove.textContent = "×";
          remove.setAttribute("aria-label", `Remove ${formatKey(code)} from ${action.label}`);
          remove.addEventListener("click", () => {
            bindings[action.id] = bindings[action.id].filter((item) => item !== code);
            render();
          });
          chip.append(label, remove);
          keys.append(chip);
        }

        if (!bindings[action.id].length) {
          const none = document.createElement("span");
          none.textContent = "None";
          keys.append(none);
        }

        const add = document.createElement("button");
        add.type = "button";
        add.className = "keybinding-add";
        add.textContent = capturing === action.id ? "PRESS KEY…" : "+ ADD";
        add.classList.toggle("is-capturing", capturing === action.id);
        add.addEventListener("click", () => {
          capturing = action.id;
          message.textContent = `Press a key to add it to ${action.label}. Press Escape to cancel.`;
          render();
        });
        row.append(name, keys, add);
        list.append(row);
      }
    }

    function begin(initialBindings) {
      bindings = Object.fromEntries(
        actions.map(({ id }) => [id, initialBindings[id].slice()]),
      );
      capturing = null;
      message.textContent = "";
      render();
    }

    function updateSdfInput() {
      const isInfinite = elements.infinite.checked;
      elements.sdf.disabled = isInfinite;
      elements.sdfUnit.textContent = isInfinite ? "∞" : "×";
    }

    function showNotice(text) {
      elements.notice.textContent = text;
      elements.notice.classList.toggle("is-visible", Boolean(text));
    }

    function open(settings, initialBindings) {
      elements.das.value = settings.dasMs;
      elements.arr.value = settings.arrMs;
      elements.dcd.value = settings.dcdMs;
      elements.infinite.checked = settings.sdf === "infinite";
      elements.sdf.value = settings.sdf === "infinite" ? 1 : settings.sdf;
      updateSdfInput();
      showNotice("");
      begin(initialBindings);
      elements.dialog.showModal();
    }

    function captureKeydown(event) {
      if (!capturing) return false;
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") {
        capturing = null;
        message.textContent = "";
        render();
        return true;
      }
      if (!event.code || event.code === "Unidentified") {
        message.textContent = "That key could not be identified. Try another.";
        return true;
      }
      const duplicate = actions.find(({ id }) => (
        id !== capturing && bindings[id].includes(event.code)
      ));
      if (duplicate) {
        message.textContent = `${formatKey(event.code)} is already assigned to ${duplicate.label}.`;
        return true;
      }
      if (!bindings[capturing].includes(event.code)) bindings[capturing].push(event.code);
      capturing = null;
      message.textContent = `${formatKey(event.code)} added.`;
      render();
      return true;
    }

    function cancel() {
      capturing = null;
      message.textContent = "";
    }

    function reset(defaults) {
      bindings = Object.fromEntries(
        actions.map(({ id }) => [id, defaults[id].slice()]),
      );
      capturing = null;
      message.textContent = "Default keybindings restored. Save to apply.";
      render();
    }

    elements.infinite.addEventListener("change", updateSdfInput);
    elements.reset.addEventListener("click", () => reset(defaultBindings));
    elements.close.addEventListener("click", () => elements.dialog.close());
    elements.cancel.addEventListener("click", () => elements.dialog.close());
    elements.dialog.addEventListener("close", cancel);
    elements.form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!elements.form.reportValidity()) return;
      const nextSettings = {
        dasMs: Number(elements.das.value),
        arrMs: Number(elements.arr.value),
        dcdMs: Number(elements.dcd.value),
        sdf: elements.infinite.checked ? "infinite" : Number(elements.sdf.value),
      };
      showNotice(saveHandler(nextSettings, bindings));
      if (!elements.notice.textContent) elements.dialog.close();
    });

    return {
      captureKeydown,
      isOpen: () => elements.dialog.open,
      open,
      setSaveHandler: (handler) => { saveHandler = handler; },
    };
  }

  return { create };
});
