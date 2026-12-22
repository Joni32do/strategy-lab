"""Kiesel's JavaScript engine against catanatron, the referee.

``web/js/kiesel/engine.js`` runs the settlers game on the phone. Here
catanatron plays whole games (random, weighted and value-function bots, two to
four seats), and the same moves run on the JavaScript engine. Every position
must agree on the legal moves, all hands, the bank, the points and the road
lengths.

Two things are checked against the official rules instead of catanatron:

* the longest road. Catanatron does not count a road that ends at a rival's
  house and keeps the award when a cut road drops below five, so the expected
  length is computed here, by a second, independent search.
* roads past a rival's house. Once a house cuts a road, catanatron still lets
  the road go on through that house. Such moves are taken out of its list,
  and a game in which its bot plays one is compared up to that move.
"""

import json
import random
import shutil
import subprocess
from pathlib import Path

import pytest

from strategy_lab.core import registry
from strategy_lab.core.game import CHANCE
from strategy_lab.core.session import Seat, Session

HERE = Path(__file__).resolve().parent
NODE = shutil.which("node")
RES = ["WOOD", "BRICK", "SHEEP", "WHEAT", "ORE"]

pytestmark = pytest.mark.skipif(NODE is None, reason="needs Node.js")


def longest_trail(board, color) -> int:
    """Longest trail of ``color`` by the official rule (edges used once, a rival's
    building may end the trail but not carry it on)."""
    edges = {tuple(sorted(e)) for e, c in board.roads.items() if c == color}
    at: dict[int, list] = {}
    for a, b in edges:
        at.setdefault(a, []).append((a, b))
        at.setdefault(b, []).append((a, b))

    def rival(n):
        return n in board.buildings and board.buildings[n][0] != color

    def grow(n, used):
        return max([len(used)] + [
            len(used) + 1 if rival(m) else grow(m, used | {e})
            for e in at.get(n, []) if e not in used
            for m in [e[0] if e[1] == n else e[1]]])

    return max([grow(n, frozenset()) for n in at], default=0)


def road_allowed(board, color, a: int, b: int) -> bool:
    """Official rule: a road starts at your own house, or goes on from your own
    road at a corner that no rival has built on."""
    from catanatron.models.board import STATIC_GRAPH
    for n in (a, b):
        house = board.buildings.get(n)
        if house is not None:
            if house[0] == color:
                return True
            continue
        if any(board.roads.get((n, m)) == color for m in STATIC_GRAPH.neighbors(n)):
            return True
    return False


def tile_ids(game):
    return {coord: tile.id for coord, tile in game.state.board.map.land_tiles.items()}


def snapshot(g, s) -> dict:
    from catanatron.state_functions import get_actual_victory_points, get_player_freqdeck
    st, b = s.game.state, s.game.state.board
    return {
        "hand": [list(get_player_freqdeck(st, c)) for c in st.colors],
        "bank": list(st.resource_freqdeck),
        "len": [longest_trail(b, c) for c in st.colors],
        "points": [get_actual_victory_points(st, c) - (2 if st.player_state[f"P{i}_HAS_ROAD"] else 0)
                   for i, c in enumerate(st.colors)],
        "owe": list(st.discard_counts),
    }


def record(players: int, bots: list[str], seed: int, goal: int = 10, cap: int = 900) -> dict:
    """One catanatron game as moves plus the referee's view of every position."""
    g = registry.create("catan", {"players": players, "trading": False, "vps_to_win": goal})
    sess = Session(g, [Seat("bot", b) for b in bots], seed)
    sess.step()                                                    # the board
    game = sess.state.game
    ids = tile_ids(game)
    land, m = {ids[c]: t for c, t in game.state.board.map.land_tiles.items()}, game.state.board.map
    island = {
        "res": [-1 if land[i].resource is None else RES.index(land[i].resource) for i in range(19)],
        "num": [land[i].number or 0 for i in range(19)],
        "dock": [5 if m.ports_by_id[i].resource is None else RES.index(m.ports_by_id[i].resource)
                 for i in range(9)],
    }

    def tidy(code):
        if not str(code).startswith("ROBBER:"):
            return code
        _, coord, victim = code.split(":")
        return f"ROBBER:{ids[tuple(int(x) for x in coord.split(','))]}:{victim}"

    def official(s, code) -> bool:
        if not code.startswith("ROAD:"):
            return True
        st = s.game.state
        return road_allowed(st.board, st.current_color(), *map(int, code[5:].split("-")))

    steps = []
    while not sess.terminal and len(steps) < cap:
        s, p = sess.state, sess.to_move()
        entry = {"p": p}
        if p != CHANCE:
            entry["legal"] = [tidy(a) for a in g.legal_actions(s) if official(s, a)]
            entry["state"] = snapshot(g, s)
        sess.step()
        entry["a"] = tidy(sess.steps[-1].action)
        if p != CHANCE and not official(s, entry["a"]):
            break
        steps.append(entry)
    return {"players": players, "goal": goal, "island": island, "steps": steps}


def referee(games: list[dict]) -> dict:
    text = "\n".join(json.dumps(g) for g in games)
    out = subprocess.run([NODE, str(HERE / "kiesel_referee.mjs")], input=text,
                         capture_output=True, text=True, timeout=300)
    assert out.stdout, out.stderr
    return json.loads(out.stdout.strip().splitlines()[-1])


@pytest.mark.parametrize("players", [2, 3, 4])
def test_engine_agrees_with_catanatron(players):
    rng = random.Random(players)
    games = [record(players, [rng.choice(["random", "wanda", "wanda", "vera"]) for _ in range(players)],
                    1000 * players + k) for k in range(8)]
    res = referee(games)
    assert res["ok"], res
    assert res["stats"]["positions"] > 1000
    assert res["stats"]["roads"] > 50         # positions with a road long enough to count
