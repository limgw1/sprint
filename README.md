# Forty

A plain HTML, CSS, and JavaScript 40 Lines sprint-game proof of concept.

## Run locally

Serve this directory with any static file server, then open `index.html` in a
modern desktop browser. For example:

```sh
python3 -m http.server 8000
```

Visit `http://localhost:8000`. No build step or third-party runtime dependency
is required.

## Verify game logic

The automated game and input tests use Node's built-in test runner:

```sh
node --test tests/*.test.cjs
```

Gameplay requirements and implementation guidance are in `context/`; see the
root `AGENTS.md` for which references apply to a given change.

