"""Dots and Boxes: rules, board variants, symmetry, the pruned endgame search
checked against plain minimax, cards, bot strength and replay."""

from __future__ import annotations

import json
import random
import time
from functools import lru_cache

import pytest

from strategy_lab.core import Seat, Session, Solver
from strategy_lab.core.match import play_logged, simulate
from strategy_lab.games.dots import START, DotsAndBoxes, board, permute


def play(g, lines, s=None):
    s = s or g.initial_state()
    for e in lines:
        s = g.apply_action(s, e)
    return s


def h(n, r, c):
    return r * n + c


def v(n, r, c):
    return n * (n + 1) + r * (n + 1) + c


def test_geometry_of_the_3x3_board():
    bd = board(3)
    assert (bd.E, bd.B) == (24, 9)
    assert bd.box_edges[0] == (h(3, 0, 0), h(3, 1, 0), v(3, 0, 0), v(3, 0, 1))
    assert bd.edge_boxes[h(3, 1, 1)] == (1, 4)               # between box 1 and box 4
    assert len(bd.border) == 12
    g = DotsAndBoxes()
    assert g.action_label(g.initial_state(), h(3, 0, 0)) == "a1-b1"
    assert g.action_label(g.initial_state(), v(3, 2, 3)) == "d3-d4"


def test_a_line_that_closes_a_box_scores_and_moves_again():
    g = DotsAndBoxes(size=2)
    s = play(g, [h(2, 0, 0), v(2, 0, 0), h(2, 1, 0)])          # box 0 has three sides
    assert s.to_move == 1 and s.scores == [0, 0]
    assert g.describe(s, v(2, 0, 1), 1) == "draws b1-b2 and closes 1 box"
    s = g.apply_action(s, v(2, 0, 1))
    assert s.scores == [0, 1] and s.boxes[0] == 1 and s.to_move == 1   # moves again
    s = g.apply_action(s, h(2, 2, 0))                           # no box: the turn passes
    assert s.to_move == 0


def test_one_line_can_close_two_boxes():
    g = DotsAndBoxes(size=2)
    s = play(g, [h(2, 0, 0), h(2, 0, 1), h(2, 1, 0), h(2, 1, 1), v(2, 0, 0), v(2, 0, 2)])
    assert g.board.gain(s.mask, v(2, 0, 1)) == 2
    mover = s.to_move
    s = g.apply_action(s, v(2, 0, 1))
    assert s.scores[mover] == 2 and s.to_move == mover


def test_end_winner_and_draw():
    g = DotsAndBoxes(size=2)
    s = g.initial_state()
    rng = random.Random(3)
    while not g.is_terminal(s):
        s = g.apply_action(s, rng.choice(g.legal_actions(s)))
    assert sum(s.scores) == 4 and all(o >= 0 for o in s.boxes)
    a, b = s.scores
    assert g.returns(s) == ([0.0, 0.0] if a == b else [1.0, -1.0] if a > b else [-1.0, 1.0])
    s.scores = [2, 2]
    assert g.winner(s) is None and g.returns(s) == [0.0, 0.0] and g.status(s, 0) == "Draw 2-2"


@pytest.mark.parametrize("start,drawn", [("american", 0), ("swedish", 12), ("icelandic", 6)])
def test_board_variants_draw_lines_at_the_start(start, drawn):
    g = DotsAndBoxes(start=start)
    s = g.initial_state()
    assert s.mask.bit_count() == drawn and s.edges.count(START) == drawn
    assert len(g.legal_actions(s)) == 24 - drawn
    if start == "icelandic":
        assert all(s.edges[v(3, r, 0)] == START and s.edges[h(3, 3, r)] == START for r in range(3))


@pytest.mark.parametrize("size", [2, 3, 4, 5])
def test_every_size_plays_to_the_end(size):
    g = DotsAndBoxes(size=size)
    rets, log, timeout = play_logged(g, [g.make_policy("chuck"), g.make_policy("cora")], 1)
    assert not timeout and len(log) == 2 * size * (size + 1)


def test_bad_params_are_rejected():
    for bad in ({"size": 1}, {"size": 6}, {"start": "danish"}):
        with pytest.raises(ValueError):
            DotsAndBoxes(**bad)


def test_symmetry_folds_rotations_and_groups_lines():
    g = DotsAndBoxes(size=2)
    s0 = g.initial_state()
    classes = g.action_classes(s0, g.legal_actions(s0))
    assert sorted(len(c) for c in classes) == [4, 8]           # inner lines, outer lines
    a = play(g, [h(2, 0, 0)])
    rot = g.board.syms[1]
    b = play(g, [rot[h(2, 0, 0)]])
    assert g.key(a) != g.key(b) and g.canonical_key(a) == g.canonical_key(b)
    assert all(permute(g.board.full, p) == g.board.full for p in g.board.syms)


@lru_cache(maxsize=None)
def plain_net(n, mask):
    """Unpruned negamax of (mover's future boxes - opponent's)."""
    bd = board(n)
    if mask == bd.full:
        return 0
    best = -99
    for e in bd.free(mask):
        gain = bd.gain(mask, e)
        child = mask | 1 << e
        best = max(best, gain + plain_net(n, child) if gain else -plain_net(n, child))
    return best


def test_pruned_endgame_search_matches_plain_minimax_on_2x2():
    bd = board(2)
    bd.memo.clear()
    rng = random.Random(0)
    for _ in range(40):
        mask = 0
        for e in rng.sample(range(bd.E), rng.randint(0, 9)):
            mask |= 1 << e
        assert bd.net(mask, [10**6]) == plain_net(2, mask)


def test_pruned_endgame_search_matches_plain_minimax_on_late_3x3_positions():
    g = DotsAndBoxes()
    bd = g.board
    rng = random.Random(1)
    for trial in range(12):
        s = g.initial_state()
        while bd.E - s.mask.bit_count() > 13:
            s = g.apply_action(s, rng.choice(g.legal_actions(s)))
        vals = dict(bd.move_values(s.mask))
        for e, val in vals.items():
            gain = bd.gain(s.mask, e)
            child = s.mask | 1 << e
            assert val == (gain + plain_net(3, child) if gain else -plain_net(3, child))


def test_2x2_is_solved_exactly_and_agrees_with_the_endgame_search():
    g = DotsAndBoxes(size=2)
    s = g.initial_state()
    value = Solver(g).value(s)
    net = board(2).net(0, [10**6])
    assert value == (1.0 if net > 0 else -1.0 if net < 0 else 0.0)


def test_take_and_no_third_cards():
    g = DotsAndBoxes(size=2)
    rng = random.Random(0)
    s = play(g, [h(2, 0, 0), v(2, 0, 0)])                      # box 0 has two sides
    assert g.card("no-third").fn(g, s, h(2, 1, 0), 0)          # its third side
    assert not g.card("no-third").fn(g, s, h(2, 0, 1), 0)
    assert g.card("take").fn(g, s, g.legal_actions(s), 0, rng) is None
    s = g.apply_action(s, h(2, 1, 0))
    assert g.card("take").fn(g, s, g.legal_actions(s), 1, rng) == v(2, 0, 1)
    assert not g.card("no-third").fn(g, s, v(2, 0, 1), 1)       # a capture is no gift


def rows_of_chains(g):
    """3x3: draw every horizontal line, so each row is a chain of three boxes."""
    s = g.initial_state()
    for r in range(4):
        for c in range(3):
            s.mask |= 1 << h(3, r, c)
            s.edges[h(3, r, c)] = 0
    return s


def test_double_deal_declines_the_last_two_when_long_chains_wait():
    g = DotsAndBoxes()
    s = play(g, [v(3, 0, 0), v(3, 0, 1)], rows_of_chains(g))   # open row 0, take its first box
    assert s.scores[s.to_move] == 1 or sum(s.scores) == 1
    legal = g.legal_actions(s)
    rng = random.Random(0)
    assert g.card("double-deal").fn(g, s, legal, s.to_move, rng) == v(3, 0, 3)
    assert g.card("take").fn(g, s, legal, s.to_move, rng) == v(3, 0, 2)
    after = g.apply_action(s, v(3, 0, 3))                       # hand over the pair
    assert after.to_move != s.to_move and g.board.gain(after.mask, v(3, 0, 2)) == 2


def test_double_deal_takes_everything_when_only_short_chains_remain():
    g = DotsAndBoxes(size=2)
    s = g.initial_state()
    for r in range(3):
        for c in range(2):
            s.mask |= 1 << h(2, r, c)
    s = play(g, [v(2, 0, 0)], s)                                # row 0 (two boxes) is open
    assert g.card("double-deal").fn(g, s, g.legal_actions(s), s.to_move, random.Random(0)) is None


def test_short_chain_opens_the_smallest_chain_in_the_middle():
    g = DotsAndBoxes(size=2)
    s = g.initial_state()
    for r in range(3):
        for c in range(2):
            s.mask |= 1 << h(2, r, c)                           # two chains of two
    pick = g.card("short-chain").fn(g, s, g.legal_actions(s), 0, random.Random(0))
    assert pick in (v(2, 0, 1), v(2, 1, 1))                     # the middle: no decline
    rng = random.Random(4)
    bd = board(3)
    g3 = DotsAndBoxes()
    greedy = g3.make_policy("greta")
    checked = 0
    for _ in range(30):                                         # quiet play up to the chains
        s = g3.initial_state()
        while not g3.is_terminal(s) and (bd.safe_edges(s.mask) or bd.captures(s.mask)):
            s = g3.apply_action(s, greedy.act(g3, s, s.to_move, rng))
        if g3.is_terminal(s):
            continue
        legal = g3.legal_actions(s)
        a = g3.card("short-chain").fn(g3, s, legal, s.to_move, rng)
        assert bd.hands_over(s.mask, a) == min(bd.hands_over(s.mask, e) for e in legal)
        checked += 1
    assert checked > 10


def test_control_card_leaves_the_opponent_short_of_safe_lines():
    g = DotsAndBoxes()
    bd = g.board
    rng = random.Random(2)
    found = 0
    for _ in range(80):
        s = g.initial_state()
        steps = rng.randint(6, 12)
        for _ in range(steps):
            safe = bd.safe_edges(s.mask)
            if not safe:
                break
            s = g.apply_action(s, rng.choice(safe))
        a = g.card("control").fn(g, s, g.legal_actions(s), s.to_move, rng)
        if a is None:
            continue
        assert bd.safe(s.mask, a) and not bd.control(s.mask | 1 << a)
        found += 1
    assert found > 5


def test_bots_get_stronger_with_their_level():
    g = DotsAndBoxes()
    pol = {b.id: g.make_policy(b.id) for b in g.bots}
    assert simulate(g, [pol["cora"], pol["randy"]], n=50, seed=3).wins(0) >= 45
    assert simulate(g, [pol["greta"], pol["randy"]], n=50, seed=3).wins(0) >= 40
    assert simulate(g, [pol["chuck"], pol["greta"]], n=50, seed=3).wins(0) > 30
    assert simulate(g, [pol["cora"], pol["chuck"]], n=30, seed=3).wins(0) > 20


def test_the_top_bot_is_fast_enough():
    g = DotsAndBoxes()
    pols = [g.make_policy("cora"), g.make_policy("cora")]
    t0 = time.perf_counter()
    for seed in range(3):
        board(3).memo.clear()
        play_logged(g, pols, seed)
    assert (time.perf_counter() - t0) / 3 < 3.0


def test_scene_has_every_line_and_box_and_the_scoreboard():
    g = DotsAndBoxes()
    s = play(g, [h(3, 0, 0)])
    sc = g.scene(s, 0)
    part = sc["parts"][0]
    assert part["view"] == "dots" and part["n"] == 3 and part["live"]
    assert len(part["edges"]) == 24 and len(part["boxes"]) == 9 and part["last"] == h(3, 0, 0)
    assert [p["score"] for p in sc["players"]] == [0, 0] and sc["players"][1]["active"]
    json.dumps(sc)


def test_a_logged_game_replays_the_same_in_a_session():
    g = DotsAndBoxes()
    for seed in (3, 11):
        seats = [Seat("bot", cards=["double-deal", "take", "no-third"]), Seat("bot", "cora")]
        pols = [g.make_policy(st.bot, cards=st.cards) for st in seats]
        rets, log, _ = play_logged(g, pols, seed)
        sess = Session(DotsAndBoxes(), [Seat.from_json(st.to_json()) for st in seats], seed)
        sess.advance()
        assert sess.log == log and sess.returns() == rets
        again = Session(DotsAndBoxes(), seats, seed, log)
        assert again.replay_error is None and again.terminal
