"""Read the feedback issues sent from the app and rebuild their positions.

The app's feedback button (web/js/ui/feedback.js) opens a GitHub issue
whose body ends in a replay: game, params, seed, seats
and the action log. This script lists those issues and replays one, so the
exact position the note talks about is on screen::

    uv run python scripts/feedback.py          # open feedback issues
    uv run python scripts/feedback.py 12       # issue 12: note, context, position

Needs the GitHub CLI (``gh``), logged in. A replay pasted into a comment
(long games go through the clipboard) is found as well.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

TABLES = ("kiesel", "kritzel", "bimmel", "stapel")   # our own tables, web/js/<name>/
REPLAY = re.compile(r"```json\s*(\{.*?\})\s*```", re.S)


def gh(*args: str) -> str:
    return subprocess.run(["gh", *args], cwd=ROOT, capture_output=True, text=True,
                          check=True).stdout


def list_open() -> None:
    # Not by label: GitHub drops labels that the repository does not have.
    issues = json.loads(gh("issue", "list", "--state", "open", "--limit", "100",
                           "--json", "number,title,createdAt,body"))
    issues = [it for it in issues if "\n- App: " in (it["body"] or "")]
    if not issues:
        print("No open feedback issues.")
    for it in issues:
        print(f"#{it['number']:<4} {it['createdAt'][:10]}  {it['title']}")


def find_replay(texts: list[str]) -> dict | None:
    for text in texts:
        for m in REPLAY.finditer(text):
            try:
                return json.loads(m.group(1))
            except json.JSONDecodeError:
                continue
    return None


def replay(data: dict) -> None:
    if data.get("game") in TABLES:       # they live in the browser (docs/tables.md)
        name, s = data["game"], data["s"]
        when = f"round {s['round']}" if "round" in s else f"turn {s['turns'] if isinstance(s.get('turns'), int) else max(s['turns'])}"
        print(f"{name.capitalize()}, {when}, phase {s['phase']}, seat {s['turn']} to move. To sit down at this table, "
              f"open the app, run this in the browser's console and then open #/{name}?go=on:\n")
        print(f"localStorage.setItem('lab.{name}.game', {json.dumps(json.dumps(data))})")
        return
    from strategy_lab.core import Seat, Session
    from strategy_lab.core import registry

    game = registry.create(data["game"], data.get("params") or {})
    seats = [Seat.from_json(s) for s in data.get("seats") or []]
    sess = Session(game, seats, int(data.get("seed") or 0), data.get("log") or [])
    viewer = next((i for i, s in enumerate(seats) if s.kind == "human"), None)
    print(f"Replayed {len(sess.steps)} steps of {game.name}"
          f" (seed {data.get('seed')}, params {data.get('params') or {}}).")
    if sess.replay_error:
        print(f"Warning: {sess.replay_error} (the rules changed since?)")
    if sess.terminal:
        print(f"Game over, returns {sess.returns()}.")
    else:
        to_move = sess.to_move()
        legal = game.legal_actions(sess.state) if to_move >= 0 else []
        print(f"To move: seat {to_move}. Legal: "
              + ", ".join(game.action_label(sess.state, a) for a in legal[:20])
              + (" ..." if len(legal) > 20 else ""))
    status = game.status(sess.state, viewer)
    if status:
        print(f"Status: {status}")
    print(json.dumps(game.scene(sess.state, viewer))[:1500])


def show(number: int) -> None:
    it = json.loads(gh("issue", "view", str(number), "--json", "title,body,comments,url"))
    body = it["body"] or ""
    note = body.split("\n---\n")[0].strip()
    context = [ln for ln in body.splitlines() if ln.startswith("- ")]
    print(f"{it['title']}\n{it['url']}\n\n{note}\n")
    print("\n".join(context))
    texts = [body] + [c.get("body", "") for c in it.get("comments", [])]
    data = find_replay(texts)
    if data is None:
        print("\nNo replay attached.")
        return
    print()
    replay(data)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("issue", nargs="?", type=int, help="issue number to open")
    args = parser.parse_args()
    if args.issue is None:
        list_open()
    else:
        show(args.issue)


if __name__ == "__main__":
    main()
