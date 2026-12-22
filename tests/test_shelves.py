"""Every game has one place in the app, and the app can start without Python."""

from __future__ import annotations

import json

import pytest

from strategy_lab.core import registry
from strategy_lab.learn import shelves
from strategy_lab.web.snapshot import SNAPSHOT, build

GAMES = [g.id for g in registry.games() if not g.draft]


def test_every_game_stands_on_exactly_one_shelf():
    placed = [g for s in shelves.SHELVES for g in s.games]
    assert sorted(placed) == sorted(set(placed))
    # Shelves may name games this build lacks (OpenSpiel is not in the browser build).
    assert set(GAMES) <= set(placed)


@pytest.mark.parametrize("gid", GAMES)
def test_every_game_says_how_well_it_is_known(gid):
    sol = shelves.SOLVED[gid]
    assert sol.way in {w.id for w in shelves.WAYS}
    assert sol.ask.endswith("?") and sol.answer.endswith((".", '."'))


def test_snapshot_is_current():
    """web/assets/catalog.json lets the home screen open before Python has
    started. Rebuild it with: python -m strategy_lab.web.snapshot"""
    assert json.loads(SNAPSHOT.read_text()) == json.loads(json.dumps(build()))
