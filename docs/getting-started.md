# Getting started

Everything runs through [uv](https://docs.astral.sh/uv/). The first command
creates `.venv` and installs the dependencies, including the vendored
`catanatron/` and `Gymnasium/` submodules:

```bash
git submodule update --init catanatron Gymnasium
uv run python -m strategy_lab serve --dev     # http://127.0.0.1:8000
```

`--dev` restarts the server when a Python file changes and reloads the page
when a file in `web/` changes. A running game survives both: it is replayed
from its action log.

## Commands

| Command | What it does |
| --- | --- |
| `uv run python -m strategy_lab serve [--dev] [--port N]` | run the app |
| `uv run python -m strategy_lab new <id>` | scaffold a new game in the Workbench |
| `uv run python -m strategy_lab check [<id> ...]` | conformance tests for all or some games |
| `uv run pytest -q` | the full test suite |
| `uv run sphinx-build -b html docs docs/_build/html` | build this documentation |

## Your data

Profile and history live in `data/` (`profile.json`,
`history.jsonl`). Set `STRATEGY_LAB_DATA=/some/dir` to keep them elsewhere.
"Reset progress" in the settings menu deletes both files.

## First visit

The app opens on the games, with no tutorial, and every game is open.
Tap one and you play at once against a Medium bot. The *Lab* switch at
the top opens the Strategy Lab: pick strategy cards, pick the opponent's
level, play 100 games, then watch the closest, fastest or longest of them
in the small window. Rules, goals and lenses sit behind the book and eye
icons under the board.
