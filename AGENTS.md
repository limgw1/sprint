# Project guidance

This repository is a plain HTML, CSS, and JavaScript 40 Lines game prototype.
The product and implementation context lives in `context/`; consult the
relevant reference before changing that area:

- Always read [`context/app-spec.md`](context/app-spec.md) before product or
  feature work.
- For piece movement, rotation, gravity, lock delay, line clearing, top-out,
  bags, or spin classification, read
  [`context/game-mechanics.md`](context/game-mechanics.md).
- For keyboard input, DAS/ARR/DCD/SDF, key configuration, KPS, or run input
  history, read [`context/controls-and-input.md`](context/controls-and-input.md).
- For layout, presentation, colors, or visual feedback, read
  [`context/visual-design.md`](context/visual-design.md).
- For code structure, conventions, testing, and verification, read
  [`context/programming-practices.md`](context/programming-practices.md).
- Check [`context/decisions.md`](context/decisions.md) when resolving an
  ambiguity or changing an accepted requirement.

These context documents are project references, not OpenCode skill definitions.
Keep implementation consistent with the accepted requirements. If a TETR.IO
detail is not clearly specified by the cited references, verify it rather than
guessing, and record any necessary decision in `context/decisions.md`.

