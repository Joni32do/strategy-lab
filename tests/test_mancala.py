"""Mancala (Kalah rules): sowing, extra turns, captures, the end sweep, variants, cards,
bot strength and replay."""

from __future__ import annotations

import json
import random

import pytest

from strategy_lab.core import Seat, Session
from strategy_lab.core.match import play_logged, simulate
from strategy_lab.games.mancala import Mancala


def at(g: Mancala, board: list[int], to_move: int = 0):
    s = g.initial_state()
    assert len(board) == len(s.board) and sum(board) == g.total
    s.board = list(board)
    s.to_move = to_move
    return s


def test_start_and_a_plain_move():
    g = Mancala()
    s = g.initial_state()
    assert s.board == [4] * 6 + [0] + [4] * 6 + [0]
    assert g.legal_actions(s) == [5, 4, 3, 2, 1, 0]
    s = g.apply_action(s, 0)                             # pit 1: four seeds into pits 2-5
    assert s.board[:7] == [0, 5, 5, 5, 5, 4, 0] and s.path == (1, 2, 3, 4)
    assert g.current_player(s) == 1 and not s.extra


def test_last_seed_in_your_store_is_an_extra_turn():
    g = Mancala()
    s = g.initial_state()
    assert g.lands_in_store(s, 2, 0)
    assert g.describe(s, 2, 0) == "sows pit 3 (4 seeds), extra turn"
    s = g.apply_action(s, 2)
    assert s.board[6] == 1 and s.extra and g.current_player(s) == 0
    assert g.status(s, 0) == "Extra turn for you"


def test_sowing_skips_the_opponents_store():
    g = Mancala()
    s = at(g, [0, 0, 0, 0, 0, 9, 0, 4, 4, 4, 4, 4, 4, 15])
    s = g.apply_action(s, 5)
    assert s.path == (6, 7, 8, 9, 10, 11, 12, 0, 1)
    assert s.board[13] == 15 and s.board[0] == 1
    assert s.captured == (1, 11) and s.board[6] == 1 + 6     # and the last seed captured


def test_capture_takes_the_last_seed_and_the_pit_opposite():
    g = Mancala()
    s = at(g, [1, 0, 0, 2, 0, 0, 10, 4, 4, 4, 5, 5, 4, 9])
    assert g.describe(s, 0, 0) == "sows pit 1 (1 seed), captures 6"
    s = g.apply_action(s, 0)                             # lands in pit 2, opposite is index 11
    assert s.captured == (1, 11) and s.gain == 6
    assert s.board[1] == 0 and s.board[11] == 0 and s.board[6] == 16
    assert g.current_player(s) == 1


def test_no_capture_from_an_empty_opposite_pit_unless_the_variant_says_so():
    board = [1, 0, 0, 2, 0, 0, 15, 4, 4, 4, 5, 0, 4, 9]
    std = Mancala()
    s = std.apply_action(at(std, board), 0)
    assert not s.captured and s.board[1] == 1 and s.board[6] == 15
    var = Mancala(empty_capture=True)
    s = var.apply_action(at(var, board), 0)
    assert s.captured == (1, 11) and s.gain == 1 and s.board[1] == 0 and s.board[6] == 16


def test_a_full_lap_ends_in_the_emptied_pit_and_captures():
    g = Mancala()
    s = at(g, [0, 13, 0, 0, 0, 1, 0, 3, 3, 3, 3, 3, 3, 16])
    s = g.apply_action(s, 1)                             # 13 seeds: once around, back home
    assert s.path[-1] == 1 and s.captured == (1, 11)
    assert s.gain == 1 + 4 and s.board[6] == 6         # pit 11 got one seed on the way


def test_game_ends_when_a_side_is_empty_and_the_rest_is_swept():
    g = Mancala()
    s = at(g, [0, 0, 0, 0, 0, 1, 20, 2, 3, 0, 0, 1, 0, 21])
    s = g.apply_action(s, 5)                             # last seed home, but the row is empty
    assert g.is_terminal(s) and g.legal_actions(s) == []
    assert s.board[6] == 21 and s.board[13] == 27 and sum(s.board) == g.total
    assert g.winner(s) == 1 and g.returns(s) == [-1.0, 1.0]
    assert g.status(s, None) == "Red wins 27 to 21"
    draw = g.apply_action(at(g, [0, 0, 0, 0, 0, 1, 23, 0, 0, 0, 0, 0, 1, 23]), 5)
    assert g.is_terminal(draw) and g.winner(draw) is None and g.returns(draw) == [0.0, 0.0]


@pytest.mark.parametrize("params", [{}, {"pits": 4, "seeds": 3}, {"pits": 5, "seeds": 6},
                                    {"seeds": 5, "empty_capture": True}])
def test_random_games_keep_every_seed_and_helpers_agree_with_the_rules(params):
    g = Mancala(**params)
    p = g.pits
    assert g.initial_state().board == [g.seeds] * p + [0] + [g.seeds] * p + [0]
    rng = random.Random(7)
    for _ in range(40):
        s = g.initial_state()
        while not g.is_terminal(s):
            me = s.to_move
            for a in g.legal_actions(s):
                after = g.apply_action(s, a)
                assert sum(after.board) == g.total
                if not after.over:
                    assert after.extra == g.lands_in_store(s, a, me)
                    assert (after.to_move == me) == after.extra
                theirs = range(g.house(1 - me, 0), g.house(1 - me, 0) + p)
                assert g.sown_across(s, a, me) == sum(1 for i in after.path if i in theirs)
                assert g.store(1 - me) not in after.path
            s = g.apply_action(s, rng.choice(g.legal_actions(s)))
        assert g.side(s, 0) == 0 and g.side(s, 1) == 0


def test_params_are_checked():
    for bad in ({"seeds": 2}, {"seeds": 7}, {"pits": 3}, {"pits": 7}):
        with pytest.raises(ValueError):
            Mancala(**bad)
    assert Mancala(seeds="5", pits="4", empty_capture="true").empty_capture is True


def test_heuristic_is_zero_sum_bounded_and_knows_a_won_store():
    g = Mancala()
    rng = random.Random(2)
    s = g.initial_state()
    while not g.is_terminal(s):
        h0 = g.heuristic(s, 0)
        assert -1 < h0 < 1 and h0 == pytest.approx(-g.heuristic(s, 1))
        s = g.apply_action(s, rng.choice(g.legal_actions(s)))
    won = at(g, [1, 0, 0, 0, 0, 0, 25, 4, 4, 4, 4, 4, 1, 1])
    assert g.heuristic(won, 0) == 0.99 and g.heuristic(won, 1) == -0.99


def test_cards():
    g = Mancala()
    rng = random.Random(0)
    s = g.initial_state()
    legal = g.legal_actions(s)
    assert g.card("extra").fn(g, s, legal, 0, rng) == 2   # only pit 3 ends in the store
    assert g.card("capture").fn(g, s, legal, 0, rng) is None
    assert g.card("nearest").fn(g, s, legal, 0, rng) == 5
    assert g.card("hoard").fn(g, s, legal, 0, rng) in (0, 1, 2)   # these drop nothing across
    # Two extra turns available: take the one next to the store first.
    two = at(g, [0, 0, 0, 3, 0, 1, 20, 4, 4, 4, 4, 4, 4, 0])
    assert g.card("extra").fn(g, two, g.legal_actions(two), 0, rng) == 5
    # Pit 1 captures 1 + 5, pit 4 captures 1 + 2.
    cap = at(g, [1, 0, 0, 1, 0, 0, 13, 4, 2, 4, 4, 5, 4, 10])
    assert g.card("capture").fn(g, cap, g.legal_actions(cap), 0, rng) == 0
    # Guard: after pit 6, Red's single seed lands in the empty pit across from Blue's 3.
    risky = at(g, [0, 0, 0, 3, 0, 2, 20, 0, 1, 0, 0, 0, 0, 22])
    assert g.threat(g.apply_action(risky, 5), 0) == 3
    assert g.card("guard").fn(g, risky, 5, 0) is True
    assert g.card("guard").fn(g, risky, 3, 0) is False      # sows the 3 seeds away
    same = at(g, [0, 0, 0, 0, 0, 1, 23, 0, 0, 0, 0, 0, 1, 23])
    assert g.card("hoard").fn(g, same, g.legal_actions(same), 0, rng) is None


def test_scene_puts_the_viewer_at_the_bottom_and_marks_the_last_move():
    g = Mancala()
    s = g.apply_action(g.initial_state(), 0)             # Blue sows pit 1, Red to move
    sc = g.scene(s, 1)
    json.dumps(sc)
    part = sc["parts"][0]
    assert part["view"] == "mancala" and part["pits"] == 6
    assert [p["owner"] for p in part["bottom"]] == [1] * 6
    assert [p["label"] for p in part["bottom"]] == ["1", "2", "3", "4", "5", "6"]
    assert [p["label"] for p in part["top"]] == ["6", "5", "4", "3", "2", "1"]
    assert part["right"]["owner"] == 1 and part["left"]["owner"] == 0
    assert [p["action"] for p in part["bottom"]] == [0, 1, 2, 3, 4, 5]
    assert all(p["action"] is None for p in part["top"])
    top = part["top"]                                    # Blue's row, seen from across
    assert top[5]["from"] and top[4]["hot"] and top[1]["end"]
    you, blue = sc["players"][1], sc["players"][0]
    assert you["name"] == "You" and you["active"] and blue["sub"] == "24 in pits"
    spectator = g.scene(s, None)["parts"][0]
    assert [p["owner"] for p in spectator["bottom"]] == [0] * 6


def test_bots_are_ordered_and_kai_beats_randy():
    g = Mancala()
    res = simulate(g, [g.make_policy("kai"), g.make_policy("randy")], n=50, seed=4)
    assert res.wins(0) >= 45
    res = simulate(g, [g.make_policy("gus"), g.make_policy("eli")], n=60, seed=3)
    assert res.wins(0) > res.wins(1)
    res = simulate(g, [g.make_policy("kai"), g.make_policy("gus")], n=20, seed=3)
    assert res.wins(0) >= 16


def test_logged_game_replays_in_a_session():
    g = Mancala(seeds=5)
    seats = [Seat("bot", cards=["extra", "guard", "capture"]), Seat("bot", "kai")]
    pols = [g.make_policy(st.bot, cards=st.cards) for st in seats]
    rets, log, _ = play_logged(g, pols, 8)
    assert any(log[i]["p"] == log[i + 1]["p"] for i in range(len(log) - 1))  # extra turns
    sess = Session(Mancala(seeds=5), seats, 8)
    sess.advance()
    assert sess.log == log and sess.returns() == rets
    again = Session(Mancala(seeds=5), seats, 8, log, strict=True)
    assert again.terminal and g.key(again.state) == g.key(sess.state)
