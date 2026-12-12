(function exposeGameView(root, factory) {
  const view = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = view;
  root.GameView = view;
})(typeof globalThis === "undefined" ? this : globalThis, function createGameView() {
  "use strict";

  function create(engine) {
    const elements = {
      actionList: document.querySelector("#action-list"),
      board: document.querySelector("#board"),
      boardOverlay: document.querySelector("#board-overlay"),
      holdEmpty: document.querySelector("#hold-empty"),
      holdPreview: document.querySelector("#hold-preview"),
      kps: document.querySelector("#kps"),
      lines: document.querySelector("#lines"),
      linesRemaining: document.querySelector("#lines-remaining"),
      nextCanvases: Array.from(document.querySelectorAll(".next-piece-row canvas")),
      overlayTitle: document.querySelector("#overlay-title"),
      personalBest: document.querySelector("#personal-best"),
      playLayout: document.querySelector(".play-layout"),
      spinCallout: document.querySelector("#spin-callout"),
      timer: document.querySelector("#timer"),
      toast: document.querySelector("#toast"),
    };
    const actionButtons = new Map(
      Array.from(elements.actionList.querySelectorAll("[data-action]"))
        .map((button) => [button.dataset.action, button]),
    );
    const liveDot = document.querySelector(".live-dot");

    function drawCell(context, x, y, size, color, alpha = 1, ghost = false) {
      const inset = Math.max(1, size * 0.055);
      context.save();
      context.globalAlpha = alpha;
      context.fillStyle = color;
      context.beginPath();
      context.roundRect(
        x * size + inset * (ghost ? 1.4 : 1),
        y * size + inset * (ghost ? 1.4 : 1),
        size - inset * (ghost ? 2.8 : 2),
        size - inset * (ghost ? 2.8 : 2),
        size * 0.1,
      );
      context.fill();
      if (ghost) {
        context.strokeStyle = color;
        context.lineWidth = Math.max(1, size * 0.055);
        context.globalAlpha = alpha * 0.55;
        context.stroke();
      } else {
        context.fillStyle = "rgba(255,255,255,0.18)";
        context.fillRect(
          x * size + inset * 1.7,
          y * size + inset * 1.7,
          size - inset * 3.4,
          Math.max(1, size * 0.08),
        );
      }
      context.restore();
    }

    function contextFor(canvas) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const context = canvas.getContext("2d");
      const ratio = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.floor(rect.width * ratio));
      const height = Math.max(1, Math.floor(rect.height * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, rect.width, rect.height);
      return { context, rect };
    }

    function fitLayout() {
      const width = elements.playLayout.clientWidth;
      if (!width) return;
      const mobile = window.matchMedia("(max-width: 680px)").matches;
      const widthLimit = mobile ? (width - 60) / 2 : (width - 100) / 3.4;
      const heightLimit = mobile ? 338 : (window.innerHeight - 250) / 2;
      const boardWidth = Math.max(60, Math.min(338, widthLimit, heightLimit));
      const previewWidth = boardWidth * 0.4 + 40;
      elements.playLayout.style.setProperty("--board-width", `${boardWidth}px`);
      elements.playLayout.style.setProperty("--board-height", `${boardWidth * 2}px`);
      elements.playLayout.style.setProperty("--hold-box-size", `${previewWidth}px`);
      elements.playLayout.style.setProperty("--preview-height", `${previewWidth / 2 + 12}px`);
    }

    function setOverlay(title, visible = true) {
      elements.overlayTitle.textContent = title;
      elements.boardOverlay.classList.toggle("is-hidden", !visible);
    }

    function setSpinCallout(label, visible = true) {
      if (visible) elements.spinCallout.textContent = label;
      elements.spinCallout.classList.toggle("is-visible", visible);
    }

    function setToast(message, visible = true) {
      if (visible) elements.toast.textContent = message;
      elements.toast.classList.toggle("is-visible", visible);
    }

    function renderBoard(game) {
      const result = contextFor(elements.board);
      if (!result) return;
      const { context, rect } = result;
      const size = Math.min(rect.width / engine.WIDTH, rect.height / engine.HEIGHT);
      const boardWidth = size * engine.WIDTH;
      const boardHeight = size * engine.HEIGHT;
      const offsetX = (rect.width - boardWidth) / 2;
      const offsetY = (rect.height - boardHeight) / 2;
      context.fillStyle = "#0d1014";
      context.fillRect(0, 0, rect.width, rect.height);
      context.save();
      context.translate(offsetX, offsetY);
      context.strokeStyle = "rgba(128, 139, 153, 0.095)";
      context.lineWidth = 1;
      for (let x = 0; x <= engine.WIDTH; x += 1) {
        context.beginPath();
        context.moveTo(Math.round(x * size) + 0.5, 0);
        context.lineTo(Math.round(x * size) + 0.5, boardHeight);
        context.stroke();
      }
      for (let y = 0; y <= engine.HEIGHT; y += 1) {
        context.beginPath();
        context.moveTo(0, Math.round(y * size) + 0.5);
        context.lineTo(boardWidth, Math.round(y * size) + 0.5);
        context.stroke();
      }
      for (const [y, row] of game.board) {
        if (y < 0 || y >= engine.HEIGHT) continue;
        row.forEach((type, x) => {
          if (type) drawCell(context, x, y, size, engine.COLORS[type]);
        });
      }
      if (game.active) {
        let ghostY = game.active.y;
        while (!engine.collides(game, game.active, game.active.x, ghostY + 1)) ghostY += 1;
        for (const cell of engine.cellsFor(game.active, game.active.x, ghostY)) {
          if (cell.y >= 0 && cell.y < engine.HEIGHT) {
            drawCell(context, cell.x, cell.y, size, engine.COLORS[game.active.type], 0.23, true);
          }
        }
        for (const cell of engine.cellsFor(game.active)) {
          if (cell.y >= 0 && cell.y < engine.HEIGHT) {
            drawCell(context, cell.x, cell.y, size, engine.COLORS[game.active.type]);
          }
        }
        const pivot = engine.pivotCell(game.active);
        if (pivot.y >= -0.5 && pivot.y < engine.HEIGHT) {
          context.beginPath();
          context.arc((pivot.x + 0.5) * size, (pivot.y + 0.5) * size, Math.max(2.1, size * 0.105), 0, Math.PI * 2);
          context.fillStyle = "#fff";
          context.shadowColor = "rgba(255,255,255,0.55)";
          context.shadowBlur = size * 0.25;
          context.fill();
          context.shadowBlur = 0;
        }
      }
      context.restore();
    }

    function renderPiece(canvas, type, size) {
      const result = contextFor(canvas);
      if (!result || !type) return;
      const { context, rect } = result;
      const cells = engine.cellsFor({ type, x: 0, y: 0, rotation: 0 });
      const minX = Math.min(...cells.map(({ x }) => x));
      const maxX = Math.max(...cells.map(({ x }) => x));
      const minY = Math.min(...cells.map(({ y }) => y));
      const maxY = Math.max(...cells.map(({ y }) => y));
      const left = (rect.width - (maxX - minX + 1) * size) / 2;
      const top = (rect.height - (maxY - minY + 1) * size) / 2;
      for (const cell of cells) {
        drawCell(context, left / size + cell.x - minX, top / size + cell.y - minY, size, engine.COLORS[type]);
      }
    }

    function renderPreviews(game) {
      elements.holdEmpty.hidden = Boolean(game.held);
      const previews = engine.nextPieces(game, 5);
      const rect = elements.board.getBoundingClientRect();
      const size = Math.min(rect.width / engine.WIDTH, rect.height / engine.HEIGHT);
      renderPiece(elements.holdPreview, game.held, size);
      elements.nextCanvases.forEach((canvas, index) => {
        renderPiece(canvas, previews[index], size);
        canvas.setAttribute("aria-label", `${previews[index]} piece ${index + 1}`);
      });
    }

    function renderActions(actions, flashes, now, live) {
      for (const { id } of actions) {
        actionButtons.get(id).classList.toggle("is-active", now < (flashes.get(id) || 0));
      }
      liveDot.classList.toggle("is-live", live);
    }

    function renderStats({ elapsedText, game, inputCount, elapsed, runStartAt, status, personalBestText }) {
      elements.timer.textContent = elapsedText;
      elements.lines.textContent = String(game.lines).padStart(2, "0");
      elements.linesRemaining.textContent = String(Math.max(0, 40 - game.lines));
      const started = runStartAt !== null && ["running", "complete", "topout"].includes(status);
      elements.kps.textContent = (started && elapsed > 0 ? inputCount / (elapsed / 1000) : 0).toFixed(2);
      elements.personalBest.textContent = personalBestText;
    }

    return {
      fitLayout,
      renderActions,
      renderBoard,
      renderPreviews,
      renderStats,
      setOverlay,
      setSpinCallout,
      setToast,
    };
  }

  return { create };
});
