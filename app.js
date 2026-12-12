(function runApplication() {
  "use strict";

  const Engine = window.TetrisEngine;
  const Input = window.GameInput;
  const View = window.GameView.create(Engine);
  const ACTIONS = [
    { id: "reset", label: "Reset" },
    { id: "rotate180", label: "Rotate 180°" },
    { id: "hold", label: "Hold" },
    { id: "rotateCCW", label: "Rotate CCW" },
    { id: "hardDrop", label: "Hard drop" },
    { id: "rotateCW", label: "Rotate CW" },
    { id: "left", label: "Move left" },
    { id: "softDrop", label: "Soft drop" },
    { id: "right", label: "Move right" },
  ];

  const DEFAULT_BINDINGS = {
    rotate180: ["KeyA"],
    rotateCCW: ["KeyS"],
    hold: ["KeyD"],
    hardDrop: ["KeyV"],
    rotateCW: ["KeyI"],
    left: ["KeyJ"],
    softDrop: ["KeyK"],
    right: ["KeyL"],
    reset: ["KeyR"],
  };

  const DEFAULT_SETTINGS = {
    dasMs: 85,
    arrMs: 0,
    dcdMs: 0,
    sdf: "infinite",
  };
  const Persistence = window.GamePersistence.create({
    keys: { settings: "forty.settings.v1", personalBest: "forty.personalBest.v1" },
    actions: ACTIONS,
    defaultSettings: DEFAULT_SETTINGS,
    defaultBindings: DEFAULT_BINDINGS,
  });

  const elements = {
    runButton: document.querySelector("#run-button"),
    runButtonLabel: document.querySelector("#run-button-label"),
    settingsButton: document.querySelector("#settings-open"),
  };

  const preferences = Persistence.loadPreferences();
  let settings = preferences.settings;
  let keybindings = preferences.keybindings;
  let personalBest = Persistence.loadPersonalBest();
  let game = Engine.createGame(Engine.createSeed(), true);
  let appStatus = "idle";
  let firstPieceSpawned = false;
  let countdownStart = 0;
  let countdownEndsAt = 0;
  let runStartAt = null;
  let elapsedMs = 0;
  let inputCount = 0;
  let inputHistory = [];
  let countdownInput = Input.createCountdownBuffer();
  let loggedDownCodes = new Set();
  let heldHorizontal = new Map();
  let activeHorizontalCode = null;
  let horizontalRepeatAt = null;
  let seenLockCount = 0;
  let actionFlashUntil = new Map();
  let toastTimeout = null;
  let spinCalloutTimeout = null;
  let previousFrame = performance.now();

  function formatTime(milliseconds) {
    const safeMs = Math.max(0, Math.floor(milliseconds || 0));
    const minutes = Math.floor(safeMs / 60000);
    const seconds = Math.floor((safeMs % 60000) / 1000);
    const millis = safeMs % 1000;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
  }

  const settingsUI = window.SettingsUI.create(ACTIONS, DEFAULT_BINDINGS);

  function actionForCode(code) {
    for (const { id } of ACTIONS) {
      if (keybindings[id].includes(code)) return id;
    }
    return null;
  }

  function updateButtonAndSettings() {
    const active = appStatus === "countdown" || appStatus === "running";
    elements.runButton.disabled = active;
    elements.runButtonLabel.textContent = active
      ? "In progress"
      : appStatus === "idle"
        ? "Start run"
        : "Retry run";
    elements.settingsButton.disabled = active;
    elements.settingsButton.title = active ? "Settings can be changed between runs" : "Open settings";
  }

  function beginRun(now = performance.now()) {
    clearTimeout(spinCalloutTimeout);
    View.setSpinCallout("", false);
    game = Engine.createGame(Engine.createSeed(), true);
    appStatus = "countdown";
    firstPieceSpawned = false;
    countdownStart = now;
    countdownEndsAt = now + 1000;
    runStartAt = null;
    elapsedMs = 0;
    inputCount = 0;
    inputHistory = [];
    countdownInput.clear();
    loggedDownCodes = new Set();
    heldHorizontal.clear();
    activeHorizontalCode = null;
    horizontalRepeatAt = null;
    seenLockCount = 0;
    actionFlashUntil.clear();
    View.setOverlay("READY?");
    updateButtonAndSettings();
    View.renderPreviews(game);
    renderAll(now);
  }

  function startGameplay() {
    appStatus = "running";
    runStartAt = null;
    elapsedMs = 0;
    loggedDownCodes = new Set();
    View.setOverlay("GO");
    updateButtonAndSettings();
  }

  function onLockEvent(now) {
    if (game.lockCount <= seenLockCount) return;
    seenLockCount = game.lockCount;
    const lockEvent = game.lastLock;
    if (lockEvent && lockEvent.spin) showSpinCallout(lockEvent.spin.label);
    View.renderPreviews(game);
    if (activeHorizontalCode) {
      horizontalRepeatAt = now + settings.dcdMs;
    }
  }

  function showSpinCallout(label) {
    clearTimeout(spinCalloutTimeout);
    View.setSpinCallout(label);
    spinCalloutTimeout = setTimeout(() => View.setSpinCallout("", false), 2000);
  }

  function recordInput(action, code, type, now) {
    if (runStartAt === null) return;
    const entry = {
      t: Math.max(0, Math.round(now - runStartAt)),
      action,
      code,
      type,
    };
    inputHistory.push(entry);
    if (type === "down") loggedDownCodes.add(code);
    else loggedDownCodes.delete(code);
  }

  function sealInputHistory(now) {
    const endTime = Math.max(0, Math.round(now - runStartAt));
    for (const code of loggedDownCodes) {
      const action = actionForCode(code);
      if (action) inputHistory.push({ t: endTime, action, code, type: "up" });
    }
    loggedDownCodes.clear();
  }

  function finishRun(now) {
    if (appStatus !== "running") return;
    elapsedMs = Math.max(0, now - runStartAt);
    sealInputHistory(now);

    if (game.status === "complete") {
      appStatus = "complete";
      const isNewPersonalBest = !personalBest || elapsedMs < personalBest.timeMs;
      if (isNewPersonalBest) {
        const candidate = {
          schemaVersion: 1,
          timeMs: elapsedMs,
          recordedAt: new Date().toISOString(),
          seed: game.seed,
          prngVersion: game.prngVersion,
          settings: { ...settings },
          keybindings: Persistence.cloneBindings(keybindings),
          lines: game.lines,
          spawnedPieces: game.spawnedPieces.slice(),
          generatedPieces: game.generatedPieces.slice(),
          inputHistory: JSON.stringify(inputHistory),
        };
        if (Persistence.savePersonalBest(candidate)) {
          personalBest = candidate;
          showToast("New personal best.");
        } else {
          showToast("Run complete, but the PB could not be saved.");
        }
      }
      View.setOverlay(isNewPersonalBest && personalBest ? "PERSONAL BEST" : "40 LINES");
    } else {
      appStatus = "topout";
      View.setOverlay("TOP OUT");
    }
    updateButtonAndSettings();
  }

  function showToast(message) {
    View.setToast(message);
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => View.setToast("", false), 2400);
  }

  function renderAll(now) {
    View.renderBoard(game);
    View.renderActions(ACTIONS, actionFlashUntil, now, appStatus === "running" && firstPieceSpawned);
    renderStats(now);
  }

  function renderStats(now) {
    const elapsed = appStatus === "running" && runStartAt !== null
      ? Math.max(0, now - runStartAt)
      : elapsedMs;
    View.renderStats({
      elapsedText: formatTime(elapsed),
      game,
      inputCount,
      elapsed,
      runStartAt,
      status: appStatus,
      personalBestText: personalBest ? formatTime(personalBest.timeMs) : "—",
    });
  }

  function updateCountdown(now) {
    const elapsed = now - countdownStart;
    if (elapsed < 500) {
      if (appStatus !== "countdown") appStatus = "countdown";
      View.setOverlay("READY?");
    } else if (elapsed < 1000) {
      if (appStatus === "countdown") startGameplay();
      View.setOverlay("GO");
    } else if (appStatus === "countdown") {
      startGameplay();
      View.setOverlay("", false);
    } else {
      View.setOverlay("", false);
    }
  }

  function processHorizontalRepeat(now) {
    if (appStatus !== "running" || !activeHorizontalCode) return;
    const held = heldHorizontal.get(activeHorizontalCode);
    if (!held || horizontalRepeatAt === null || now < horizontalRepeatAt) return;
    const direction = held.direction;
    if (settings.arrMs === 0) {
      Engine.moveToWall(game, direction, now);
      horizontalRepeatAt = Number.POSITIVE_INFINITY;
    } else {
      Engine.move(game, direction, 0, now, "player");
      horizontalRepeatAt = now + settings.arrMs;
    }
  }

  function activateCountdownMovement(now) {
    runStartAt = now;
    const buffered = countdownInput.drain();
    for (const event of buffered.events) {
      if (event.type === "down") {
        inputCount += 1;
        recordInput(event.action, event.code, "down", now);
        flashAction(event.action, now);
        if (event.action === "left") Engine.move(game, -1, 0, now, "player");
        else if (event.action === "right") Engine.move(game, 1, 0, now, "player");
        else if (event.action === "softDrop") {
          if (settings.sdf === "infinite") Engine.sonicDrop(game, now);
          else Engine.move(game, 0, 1, now, "player");
        }
      } else if (loggedDownCodes.has(event.code)) {
        recordInput(event.action, event.code, "up", now);
      }
    }

    for (const { action, code, order } of buffered.held) {
      if (action === "left" || action === "right") {
        heldHorizontal.set(code, {
          direction: action === "left" ? -1 : 1,
          pressedAt: order,
        });
      }
    }
    if (heldHorizontal.size) selectNextHorizontal(now);
  }

  function animationFrame(now) {
    const deltaSeconds = Math.min(0.05, Math.max(0, (now - previousFrame) / 1000));
    previousFrame = now;

    if (appStatus === "countdown") {
      updateCountdown(now);
    }
    if (appStatus === "running") {
      if (!firstPieceSpawned && now >= countdownEndsAt) {
        firstPieceSpawned = Engine.spawnFirstPiece(game);
        if (firstPieceSpawned) activateCountdownMovement(now);
        View.setOverlay("", false);
        View.renderPreviews(game);
      }
      if (firstPieceSpawned) {
        processHorizontalRepeat(now);
        const softDropHeld = Array.from(loggedDownCodes)
          .some((code) => actionForCode(code) === "softDrop");
        if (softDropHeld && settings.sdf === "infinite") {
          Engine.sonicDrop(game, now);
        }
        const factor = softDropHeld && settings.sdf !== "infinite"
          ? settings.sdf
          : 1;
        Engine.tick(game, deltaSeconds, now, factor);
        onLockEvent(now);
      }
      if (game.status === "complete" || game.status === "topout") finishRun(now);
      renderStats(now);
    }

    View.renderBoard(game);
    View.renderActions(ACTIONS, actionFlashUntil, now, appStatus === "running" && firstPieceSpawned);
    requestAnimationFrame(animationFrame);
  }

  function flashAction(action, now) {
    actionFlashUntil.set(action, now + 170);
  }

  function horizontalAction(action, code, now) {
    const direction = action === "left" ? -1 : 1;
    heldHorizontal.set(code, { direction, pressedAt: now });
    activeHorizontalCode = code;
    horizontalRepeatAt = now + settings.dasMs;
    Engine.move(game, direction, 0, now, "player");
  }

  function selectNextHorizontal(now) {
    const entries = Array.from(heldHorizontal.entries());
    if (!entries.length) {
      activeHorizontalCode = null;
      horizontalRepeatAt = null;
      return;
    }
    entries.sort((a, b) => b[1].pressedAt - a[1].pressedAt);
    const [code, held] = entries[0];
    activeHorizontalCode = code;
    horizontalRepeatAt = now + settings.dasMs;
    return held;
  }

  function resumeHeldHorizontalAfterRotation(now) {
    if (!activeHorizontalCode) return;
    const held = heldHorizontal.get(activeHorizontalCode);
    if (!held) return;
    horizontalRepeatAt = Engine.resumeHeldHorizontalAfterRotation(
      game,
      held.direction,
      settings.arrMs,
      horizontalRepeatAt,
      now,
    );
  }

  function updateHeldCode(code, pressed, now) {
    if (pressed) {
      const action = actionForCode(code);
      if (action === "left" || action === "right") {
        horizontalAction(action, code, now);
      }
      return;
    }
    if (heldHorizontal.has(code)) {
      heldHorizontal.delete(code);
      if (activeHorizontalCode === code) selectNextHorizontal(now);
    }
  }

  function onKeyDown(event) {
    if (settingsUI.isOpen()) {
      settingsUI.captureKeydown(event);
      return;
    }
    const action = actionForCode(event.code);
    if (!action) return;
    event.preventDefault();
    if (event.repeat) return;

    const now = performance.now();
    if (action === "reset") {
      flashAction(action, now);
      beginRun(now);
      return;
    }
    if (
      (appStatus === "countdown" || (appStatus === "running" && !firstPieceSpawned))
      && countdownInput.press(action, event.code)
    ) {
      return;
    }
    if (appStatus !== "running" || !firstPieceSpawned) return;

    inputCount += 1;
    recordInput(action, event.code, "down", now);
    flashAction(action, now);
    updateHeldCode(event.code, true, now);

    if (!game.active || game.status !== "playing") return;
    if (action === "rotateCW") {
      if (Engine.rotate(game, 1, now)) resumeHeldHorizontalAfterRotation(now);
    } else if (action === "rotateCCW") {
      if (Engine.rotate(game, -1, now)) resumeHeldHorizontalAfterRotation(now);
    } else if (action === "rotate180") {
      if (Engine.rotate(game, 2, now)) resumeHeldHorizontalAfterRotation(now);
    }
    else if (action === "hardDrop") Engine.hardDrop(game, now);
    else if (action === "hold") {
      const changedPiece = Engine.hold(game, now);
      View.renderPreviews(game);
      if (changedPiece && activeHorizontalCode) {
        horizontalRepeatAt = now + settings.dcdMs;
      }
    }
    else if (action === "softDrop") {
      if (settings.sdf === "infinite") Engine.sonicDrop(game, now);
      else Engine.move(game, 0, 1, now, "player");
    }

    onLockEvent(now);
    if (game.status === "complete" || game.status === "topout") finishRun(now);
    renderAll(now);
  }

  function onKeyUp(event) {
    const now = performance.now();
    countdownInput.release(event.code);
    updateHeldCode(event.code, false, now);
    if (loggedDownCodes.has(event.code)) {
      const action = actionForCode(event.code);
      if (action) recordInput(action, event.code, "up", now);
    }
  }

  function openSettings() {
    if (appStatus === "running" || appStatus === "countdown") return;
    settingsUI.open(settings, keybindings);
  }

  function applySettings(nextSettings, nextBindings) {
    if (
      !Persistence.isValidMs(nextSettings.dasMs)
      || !Persistence.isValidMs(nextSettings.arrMs)
      || !Persistence.isValidMs(nextSettings.dcdMs)
      || (nextSettings.sdf !== "infinite" && (
        !Number.isFinite(nextSettings.sdf)
        || nextSettings.sdf < 0.1
        || nextSettings.sdf > 41
      ))
    ) {
      return "Use DAS/ARR/DCD values from 0–1000 ms and SDF from 0.1–41× or infinite.";
    }
    settings = nextSettings;
    keybindings = Persistence.cloneBindings(nextBindings);
    if (Persistence.savePreferences(settings, keybindings)) {
      showToast("Settings saved for your next run.");
    } else {
      showToast("Settings could not be saved in this browser.");
    }
    updateButtonAndSettings();
    return "";
  }

  elements.runButton.addEventListener("click", () => beginRun(performance.now()));
  elements.settingsButton.addEventListener("click", openSettings);
  settingsUI.setSaveHandler(applySettings);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("keyup", onKeyUp);

  View.fitLayout();
  View.setOverlay("", false);
  updateButtonAndSettings();
  View.renderPreviews(game);
  renderAll(performance.now());
  requestAnimationFrame(animationFrame);
})();
