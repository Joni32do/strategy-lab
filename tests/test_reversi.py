"""Reversi: rules on hand-built positions, bitboards against a naive engine, symmetry,
cards, bot strength and replay."""

from __future__ import annotations

import json
import random

import pytest

from strategy_lab.core import Seat, Session
from strategy_lab.core.match import play_logged, simulate
from strategy_lab.games.reversi import PASS, Reversi

EMPTY8 = ["........"] * 8


def rows_with(*top: str, n: int = 8) -> list[str]:
    return list(top) + ["." * n] * (n - len(top))


def naive(g: Reversi, s, cell: int) -> list[int]:
    """Cells flipped by a disc on ``cell``, walking the eight directions one by one."""
    n, me = g.n, s.to_move
    owner = {i: p for p in (0, 1) for i in range(n * n) if s.discs[p] >> i & 1}
    if cell in owner:
        return []
    r, c = divmod(cell, n)
    out = []
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if dr == dc == 0:
                continue
            run, rr, cc = [], r + dr, c + dc
            while 0 <= rr < n and 0 <= cc < n and owner.get(rr * n + cc) == 1 - me:
                run.append(rr * n + cc)
                rr, cc = rr + dr, cc + dc
            if run and 0 <= rr < n and 0 <= cc < n and owner.get(rr * n + cc) == me:
                out += run
    return sorted(out)


def test_start_position_and_opening_moves():
    g = Reversi()
    s = g.initial_state()
    assert g.counts(s) == (2, 2) and g.current_player(s) == 0
    assert g.cell_name(27) == "d5" and s.discs[0] >> 27 & 1      # dark on d5 and e4
    assert sorted(g.action_label(s, a) for a in g.legal_actions(s)) == ["c4", "d3", "e6", "f5"]
    after = g.apply_action(s, g.legal_actions(s)[0])
    assert g.counts(after) == (4, 1) and g.current_player(after) == 1


def test_a_move_flips_every_trapped_line_at_once():
    g = Reversi()
    s = g.position(rows_with("X.X.X...",
                             ".OOO....",
                             "XO......"))
    cell = 2 * 8 + 2                                         # c6
    assert cell in g.legal_actions(s)
    assert g.flips(s, cell, 0).bit_count() == 4
    after = g.apply_action(s, cell)
    assert g.counts(after) == (9, 0) and g.is_terminal(after)
    assert g.describe(s, cell, 0) == "plays c6, flips 4"


def test_a_move_must_flip_and_a_player_without_one_passes():
    g = Reversi()
    s = g.position(rows_with("OX......"), to_move=0)         # blue cannot trap the corner
    assert g.legal_actions(s) == [PASS] and not g.is_terminal(s)
    assert g.status(s, 0) == "You must pass"
    s = g.apply_action(s, PASS)
    assert g.current_player(s) == 1 and g.legal_actions(s) == [2]
    s = g.apply_action(s, 2)                                  # red flips blue's last disc
    assert g.is_terminal(s) and g.legal_actions(s) == []
    assert g.winner(s) == 1 and g.returns(s) == [-1.0, 1.0]
    assert g.scores(s) == [0, 64]                              # empty squares go to the winner


def test_game_ends_when_neither_side_can_move_and_draws_count():
    g = Reversi(size=6)
    full = ["XXXOOO"] * 6
    s = g.position(full)
    assert g.is_terminal(s) and g.winner(s) is None and g.returns(s) == [0.0, 0.0]
    assert g.status(s, None) == "Draw, 18 to 18"


@pytest.mark.parametrize("size", [8, 6])
def test_bitboards_match_a_naive_engine_in_random_games(size):
    g = Reversi(size=size)
    rng = random.Random(size)
    for _ in range(40):
        s = g.initial_state()
        while not g.is_terminal(s):
            legal = g.legal_actions(s)
            cells = [i for i in range(size * size) if naive(g, s, i)]
            assert sorted(a for a in legal if a != PASS) == cells
            assert (legal == [PASS]) == (not cells)
            for a in cells:
                flips = g.flips(s, a, s.to_move)
                assert [i for i in range(size * size) if flips >> i & 1] == naive(g, s, a)
            s = g.apply_action(s, rng.choice(legal))
        a, b = g.counts(s)
        assert g.returns(s) == ([1.0, -1.0] if a > b else [-1.0, 1.0] if b > a else [0.0, 0.0])


def test_six_by_six_variant():
    g = Reversi(size="6")
    s = g.initial_state()
    assert g.n == 6 and g.counts(s) == (2, 2)
    assert sorted(g.action_label(s, a) for a in g.legal_actions(s)) == ["b3", "c2", "d5", "e4"]
    with pytest.raises(ValueError):
        Reversi(size=7)


def test_symmetry_folds_the_four_opening_moves():
    g = Reversi()
    s = g.initial_state()
    legal = g.legal_actions(s)
    assert g.action_classes(s, legal) == [sorted(legal)]
    keys = {g.canonical_key(g.apply_action(s, a)) for a in legal}
    assert len(keys) == 1
    assert len({g.key(g.apply_action(s, a)) for a in legal}) == 4
    lonely = g.position(rows_with("OX......"))
    assert g.action_classes(lonely, g.legal_actions(lonely)) == [[PASS]]


def test_heuristic_is_zero_sum_and_bounded():
    g = Reversi()
    rng = random.Random(4)
    s = g.initial_state()
    while not g.is_terminal(s):
        h0, h1 = g.heuristic(s, 0), g.heuristic(s, 1)
        assert -1 < h0 < 1 and h0 == pytest.approx(-h1)
        s = g.apply_action(s, rng.choice(g.legal_actions(s)))
    corner = g.position(rows_with("X.......", ".O......", "..X....."), to_move=1)
    assert g.heuristic(corner, 0) > 0.2                       # a corner is worth a lot


def test_cards():
    g = Reversi()
    rng = random.Random(0)
    # Blue may take either top corner, play d7 or d5 (one flip each) or c5 (two flips).
    s = g.position(rows_with(".OX..XO.",
                             ".XO.....",
                             "..O....."))
    legal = g.legal_actions(s)
    assert sorted(legal) == [0, 7, 11, 26, 27]
    assert legal[:2] == [0, 7]                                 # corners are tried first
    assert g.card("corner").fn(g, s, legal, 0, rng) in (0, 7)
    assert g.card("corner").fn(g, s, [11, 26], 0, rng) is None
    assert g.card("greedy").fn(g, s, legal, 0, rng) == 26
    assert g.card("quiet").fn(g, s, legal, 0, rng) in (0, 7, 11, 27)
    left = {a: g.replies(s, a, 0) for a in legal}
    assert left[g.card("mobility").fn(g, s, legal, 0, rng)] == min(left.values())
    assert g.card("edge").fn(g, s, [11, 26, 7], 0, rng) == 7
    start = g.initial_state()
    sl = g.legal_actions(start)
    assert g.card("edge").fn(g, start, sl, 0, rng) is None
    for cid in ("corner", "greedy", "quiet", "mobility", "edge"):
        assert g.card(cid).fn(g, start, [PASS], 0, rng) is None
    # "Don't open a corner": X- and C-squares, but only next to an empty corner.
    no_x = g.card("no-x").fn
    assert no_x(g, start, 9, 0) and no_x(g, start, 1, 0) and no_x(g, start, 8, 0)
    assert not no_x(g, start, 2, 0) and not no_x(g, start, 0, 0) and not no_x(g, start, PASS, 0)
    taken = g.position(rows_with("X......."))
    assert not no_x(g, taken, 9, 0) and no_x(g, taken, 14, 0)


def test_scene_marks_legal_squares_last_move_and_scores():
    g = Reversi()
    s = g.apply_action(g.initial_state(), 20)                 # e6
    sc = g.scene(s, 0)
    json.dumps(sc)
    board = sc["parts"][0]
    assert board["view"] == "grid" and board["rows"] == 8 and board["coords"]
    acts = sorted(c["action"] for c in board["cells"] if "action" in c)
    assert acts == sorted(g.legal_actions(s))
    assert board["cells"][20]["tone"] == "last"
    you, red = sc["players"]
    assert you["name"] == "You" and you["score"] == 4 and red["score"] == 1
    assert red["active"] and red["sub"] == "3 moves"


def test_otto_beats_randy_and_the_levels_are_ordered():
    g = Reversi()
    otto, randy = g.make_policy("otto"), g.make_policy("randy")
    res = simulate(g, [otto, randy], n=50, seed=2)
    assert res.wins(0) >= 45
    six = Reversi(size=6)
    res = simulate(six, [six.make_policy("cora"), six.make_policy("greta")], n=40, seed=1)
    assert res.wins(0) > res.wins(1)


def test_logged_game_replays_in_a_session():
    g = Reversi()
    seats = [Seat("bot", cards=["corner", "no-x", "quiet"]), Seat("bot", "otto")]
    pols = [g.make_policy(st.bot, cards=st.cards) for st in seats]
    rets, log, _ = play_logged(g, pols, 5)
    sess = Session(Reversi(), seats, 5)
    sess.advance()
    assert sess.log == log and sess.returns() == rets
    again = Session(Reversi(), seats, 5, log, strict=True)
    assert again.terminal and g.key(again.state) == g.key(sess.state)
