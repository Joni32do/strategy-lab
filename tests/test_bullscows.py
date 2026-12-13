"""Bulls and Cows: scoring, digit entry, the two-player race, the guess cap,
secrets that never leak, cards, bot strength and replay."""

from __future__ import annotations

import json
import random
import statistics

import pytest

from strategy_lab.core import CHANCE, Seat, Session
from strategy_lab.core.match import play_logged, simulate
from strategy_lab.games.bullscows import BullsAndCows, best_guess, code_list, score


def deal(g, *codes):
    """Draw the given secrets (as tuples) at the chance nodes."""
    s = g.initial_state()
    for c in codes:
        assert g.current_player(s) == CHANCE
        s = g.apply_action(s, g.codes.index(tuple(c)))
    return s


def guess(g, s, code):
    for d in code:
        s = g.apply_action(s, d)
    return s


def test_score_follows_the_source_example():
    assert score((1, 2, 3, 4), (4, 2, 7, 1)) == (1, 2)         # 1 bull (2), 2 cows (4, 1)
    assert score((4, 2, 7, 1), (4, 2, 7, 1)) == (4, 0)
    assert score((5, 6, 8, 9), (4, 2, 7, 1)) == (0, 0)
    assert score((1, 1, 2, 2), (1, 2, 1, 1)) == (1, 2)         # repeats count once per copy


def test_code_lists():
    assert len(code_list(10, 4, False)) == 5040
    assert len(code_list(10, 4, True)) == 10_000
    assert len(code_list(6, 3, False)) == 120
    codes = code_list(10, 4, False)
    assert list(codes) == sorted(codes) and codes[0] == (0, 1, 2, 3)


def test_secrets_are_uniform_chance_outcomes():
    g = BullsAndCows()
    s = g.initial_state()
    outs = g.chance_outcomes(s)
    assert len(outs) == 5040 and abs(sum(p for _, p in outs) - 1) < 1e-9
    s = deal(g, (4, 2, 7, 1), (0, 1, 2, 3))
    assert g.current_player(s) == 0 and s.secrets == [g.codes.index((4, 2, 7, 1)), 0]


def test_digits_are_typed_one_by_one_and_scored_at_once():
    g = BullsAndCows()
    s = deal(g, (4, 2, 7, 1), (0, 1, 2, 3))
    s = guess(g, s, [1, 2])
    assert 1 not in g.legal_actions(s) and 2 not in g.legal_actions(s)
    assert len(g.legal_actions(s)) == 8 and g.current_player(s) == 0
    assert g.describe(s, 3, 0) == "types 3"
    s = g.apply_action(s, 3)
    assert g.describe(s, 4, 0) == "guesses 1234: 1B 2C"
    s = g.apply_action(s, 4)
    assert s.guesses[0] == [((1, 2, 3, 4), 1, 2)] and s.entry == [] and g.current_player(s) == 1
    assert len(g.legal_actions(s)) == 10


def test_repeats_allow_every_digit():
    g = BullsAndCows(repeats=True)
    s = deal(g, (1, 1, 2, 2), (0, 0, 0, 0))
    s = guess(g, s, [1, 1])
    assert len(g.legal_actions(s)) == 10
    s = guess(g, s, [2, 2])
    assert s.solved[0] == 1


def test_the_round_finishes_and_fewer_guesses_win():
    g = BullsAndCows()
    s = deal(g, (4, 2, 7, 1), (0, 1, 2, 3))
    s = guess(g, s, (5, 6, 8, 9))                       # seat 0 misses
    s = guess(g, s, (5, 6, 8, 9))                       # seat 1 misses
    s = guess(g, s, (4, 2, 7, 1))                       # seat 0 cracks it in 2
    assert not g.is_terminal(s) and g.current_player(s) == 1   # seat 1 still guesses
    s1 = guess(g, s, (0, 1, 2, 3))                      # seat 1 cracks it in 2 too
    assert g.is_terminal(s1) and g.returns(s1) == [0.0, 0.0] and g.status(s1, 0) == "Draw"
    s2 = guess(g, s, (9, 8, 7, 6))
    assert g.is_terminal(s2) and g.returns(s2) == [1.0, -1.0] and g.status(s2, 0) == "You win"


def test_the_second_player_can_win_in_the_same_round():
    g = BullsAndCows()
    s = deal(g, (4, 2, 7, 1), (0, 1, 2, 3))
    s = guess(g, s, (5, 6, 8, 9))
    s = guess(g, s, (0, 1, 2, 3))
    assert g.is_terminal(s) and g.returns(s) == [-1.0, 1.0]


def test_the_guess_cap_ends_in_a_draw_or_a_penalty():
    g = BullsAndCows(cap=5)
    s = deal(g, (4, 2, 7, 1), (0, 1, 2, 3))
    for _ in range(5):
        s = guess(g, s, (5, 6, 8, 9))
        assert not g.is_terminal(s)
        s = guess(g, s, (5, 6, 8, 9))
    assert g.is_terminal(s) and g.returns(s) == [0.0, 0.0]
    solo = BullsAndCows(players=1, cap=5)
    s = deal(solo, (4, 2, 7, 1))
    for _ in range(5):
        s = guess(solo, s, (5, 6, 8, 9))
    assert solo.is_terminal(s) and solo.returns(s) == [-6.0]
    s = guess(solo, deal(solo, (4, 2, 7, 1)), (4, 2, 7, 1))
    assert solo.returns(s) == [-1.0] and solo.status(s, 0) == "Cracked in 1"


@pytest.mark.parametrize("params", [{"players": 1}, {"length": 3}, {"length": 5},
                                    {"symbols": 6}, {"repeats": True, "symbols": 8},
                                    {"cap": 20}])
def test_every_variant_plays_with_every_bot(params):
    g = BullsAndCows(**params)
    for b in g.bots:
        rets, log, timeout = play_logged(g, [g.make_policy(b.id)] * g.num_players, 2)
        assert not timeout and len(rets) == g.num_players


def test_bad_params_are_rejected():
    for bad in ({"players": 3}, {"length": 2}, {"length": 6}, {"symbols": 5}, {"cap": 4}):
        with pytest.raises(ValueError):
            BullsAndCows(**bad)


def test_secrets_never_leak_before_the_end():
    g = BullsAndCows()
    seats = [Seat("bot", "lotte"), Seat("bot", "emmy")]
    sess = Session(g, seats, 5)
    sess.step()
    sess.step()                                          # both secrets drawn
    for i in (0, 1):
        assert sess.steps[i].private == ()
        for viewer in (0, 1):
            assert sess.steps[i].to_json(i, viewer)["hidden"]
        assert sess.steps[i].label == "secret"
        assert "secret code for" in sess.steps[i].text
    codes = ["".join(map(str, g.codes[x])) for x in sess.state.secrets]
    while not sess.terminal:
        s = sess.state
        for viewer in (0, 1, None):
            sc = g.scene(s, viewer)
            assert all(b["secret"] is None for b in sc["parts"][0]["boards"])
            text = json.dumps(sc)
            assert '"secret": [' not in text
        for seat in (0, 1):
            obs = g.observation(s, seat)
            guessed = {"".join(map(str, gg)) for gs in s.guesses for gg, _, _ in gs}
            assert all(c not in obs for c in codes if c not in guessed)
        sess.step()
    end = g.scene(sess.state, 0)["parts"][0]["boards"]
    assert ["".join(map(str, b["secret"])) for b in end] == codes


def test_cards():
    g = BullsAndCows()
    rng = random.Random(0)
    s = deal(g, (4, 2, 7, 1), (0, 1, 2, 3))
    s = guess(g, s, (1, 2, 3, 4))                        # 1B 2C
    s = guess(g, s, (5, 6, 7, 8))                        # seat 1's turn
    s = guess(g, s, (5, 6, 8, 9))                        # 0B 0C: 5, 6, 8, 9 are dead
    s = guess(g, s, (5, 6, 7, 8))
    belief = set(g.belief(s, 0))
    assert (4, 2, 7, 1) in belief and all(score((1, 2, 3, 4), c) == (1, 2) for c in belief)
    t = s
    for _ in range(4):                                    # consistent: the guess can be the secret
        t = g.apply_action(t, g.card("consistent").fn(g, t, g.legal_actions(t), 0, rng))
    assert t.guesses[0][-1][0] in belief
    fresh = g.card("fresh").fn(g, s, g.legal_actions(s), 0, rng)
    assert fresh in (0, 7)
    dead = [d for d in g.legal_actions(s) if g.card("dead").fn(g, s, d, 0)]
    assert dead == [5, 6, 8, 9]
    first = best_guess(10, 4, False, g.history(s, 0), ())
    t = s
    for k in range(4):                                    # info: one coherent guess
        d = g.card("info").fn(g, t, g.legal_actions(t), 0, rng)
        assert d == first[k]
        t = g.apply_action(t, d)


def test_bots_get_stronger_with_their_level():
    g = BullsAndCows()
    pol = {b.id: g.make_policy(b.id) for b in g.bots}
    assert simulate(g, [pol["emmy"], pol["randy"]], n=50, seed=1).wins(0) >= 45
    assert simulate(g, [pol["fritz"], pol["randy"]], n=50, seed=1).wins(0) >= 45
    solo = BullsAndCows(players=1, cap=20)
    avg = {b: -statistics.mean(play_logged(solo, [solo.make_policy(b)], seed)[0][0]
                               for seed in range(40)) for b in ("fritz", "lotte", "emmy")}
    assert avg["emmy"] < avg["lotte"] < avg["fritz"]
    assert avg["emmy"] < 5.6


def test_a_logged_game_replays_the_same_in_a_session():
    g = BullsAndCows()
    for seed in (3, 11):
        seats = [Seat("bot", cards=["dead", "consistent"]), Seat("bot", "emmy")]
        pols = [g.make_policy(st.bot, cards=st.cards) for st in seats]
        rets, log, _ = play_logged(g, pols, seed)
        sess = Session(BullsAndCows(), [Seat.from_json(st.to_json()) for st in seats], seed)
        sess.advance()
        assert sess.log == log and sess.returns() == rets
        again = Session(BullsAndCows(), seats, seed, log)
        assert again.replay_error is None and again.terminal


def test_scene_keypad_and_sheets():
    g = BullsAndCows()
    s = guess(g, deal(g, (4, 2, 7, 1), (0, 1, 2, 3)), (1, 2))
    sc = g.scene(s, 0)
    part = sc["parts"][0]
    assert part["view"] == "codebreak" and part["length"] == 4 and part["cap"] == 10
    keys = {k["digit"]: k.get("action") for k in part["keys"]}
    assert len(keys) == 10 and keys[1] is None and keys[2] is None and keys[5] == 5
    assert part["boards"][0]["entry"] == [1, 2] and part["boards"][1]["entry"] == []
    assert sc["players"][0]["active"] and not sc["players"][1].get("active")
    json.dumps(sc)
