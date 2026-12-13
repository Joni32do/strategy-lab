"""Liar's Dice: rolls, bids, the call, wild ones, the bid board, hidden dice, bots, replay."""

from __future__ import annotations

import itertools
import json
import math
import random
import time

import pytest

from strategy_lab.core import CHANCE, Seat, Session
from strategy_lab.core.match import play_logged, simulate
from strategy_lab.games.liarsdice import (
    LIAR,
    LiarsDice,
    OddsPolicy,
    roll_outcomes,
    tail,
)


def rolled(g, *hands):
    """Roll the given dice (strings like ``"233"``) for the seats in order."""
    s = g.initial_state()
    for h in hands:
        assert g.current_player(s) == CHANCE
        s = g.apply_action(s, h)
    return s


def bid(g, s, *actions):
    for a in actions:
        s = g.apply_action(s, a)
    return s


@pytest.mark.parametrize("k", [1, 2, 3, 5])
def test_roll_outcomes_are_sorted_multisets_with_exact_odds(k):
    outs = dict(roll_outcomes(k))
    assert len(outs) == math.comb(k + 5, 5)
    assert math.isclose(sum(outs.values()), 1.0)
    brute: dict[str, float] = {}
    for roll in itertools.product(range(1, 7), repeat=k):
        key = "".join(map(str, sorted(roll)))
        brute[key] = brute.get(key, 0) + 6.0 ** -k
    assert all(math.isclose(outs[key], p) for key, p in brute.items())


def test_binomial_tail():
    assert tail(3, 0, 1 / 6) == 1.0 and tail(3, 4, 1 / 6) == 0.0
    assert math.isclose(tail(2, 1, 1 / 6), 1 - (5 / 6) ** 2)
    assert math.isclose(tail(4, 2, 1 / 3), sum(math.comb(4, x) * (1 / 3) ** x * (2 / 3) ** (4 - x)
                                              for x in (2, 3, 4)))


def test_rolls_go_round_then_seat_zero_opens():
    g = LiarsDice()
    s = rolled(g, "233", "156")
    assert s.dice == [[2, 3, 3], [1, 5, 6]] and g.current_player(s) == 0
    legal = g.legal_actions(s)
    assert LIAR not in legal and len(legal) == 36 and legal[0] == "1-1" and legal[-1] == "6-6"


def test_a_raise_is_more_dice_or_the_same_count_of_a_higher_face():
    g = LiarsDice()
    s = bid(g, rolled(g, "233", "156"), "2-3")
    legal = g.legal_actions(s)
    assert legal[:3] == ["2-4", "2-5", "2-6"] and "2-3" not in legal and "2-2" not in legal
    assert "3-1" in legal and "6-6" in legal and legal[-1] == LIAR
    assert g.current_player(s) == 1


@pytest.mark.parametrize("call_on,wild,winner", [
    ("3-3", True, 0),      # 3, 3 and a wild 1: holds, the bidder (seat 0) wins
    ("4-3", True, 1),      # only three count: the caller (seat 1) wins
    ("3-3", False, 1),     # without wild ones only two 3s
    ("1-1", True, 0),      # a bid on ones counts ones only
    ("2-1", True, 1),
])
def test_liar_reveals_and_the_right_player_wins(call_on, wild, winner):
    g = LiarsDice(wild=wild)
    s = bid(g, rolled(g, "233", "156"), call_on, LIAR)
    assert g.is_terminal(s) and s.winner == winner and s.loser == 1 - winner
    assert g.returns(s)[winner] == 1.0 and g.returns(s)[1 - winner] == -1.0


def test_three_players_the_bystander_gets_zero():
    g = LiarsDice(players=3)
    s = bid(g, rolled(g, "233", "156", "444"), "1-4", "5-4", LIAR)   # seat 2 calls seat 1
    assert s.caller == 2 and g.returns(s) == [0.0, -1.0, 1.0]
    assert g.status(s, 0) == "Round over" and g.status(s, 2) == "You win"


def test_the_bid_board_shows_six_quantities_and_holds_every_bid():
    g = LiarsDice(players=4, dice=5)                    # 20 dice in play
    s = rolled(g, "11111", "22222", "33333", "44444")
    assert g.window(s) == (1, 6)
    s = bid(g, s, "3-2")
    assert g.window(s) == (3, 8)
    legal = g.legal_actions(s)
    assert max(int(a.split("-")[0]) for a in legal if a != LIAR) == 8
    s = bid(g, s, "8-6", "12-1", "17-6")
    assert g.window(s) == (15, 20)
    board = g.scene(s, 0)["parts"][4]                    # four dice rows, then the board
    assert board["view"] == "grid" and board["rows"] == 6 and board["cols"] == 7
    on_board = {c["action"] for c in board["cells"] if "action" in c}
    assert on_board == {a for a in g.legal_actions(s) if a != LIAR}
    assert g.scene(s, 0)["parts"][5]["choices"] == [{"action": LIAR, "label": "Liar!"}]
    small = LiarsDice(players=2, dice=1)
    assert small.rows == 2 and small.window(rolled(small, "3", "4")) == (1, 2)


def test_scene_marks_the_bids_and_reveals_dice_only_at_the_end():
    g = LiarsDice()
    s = bid(g, rolled(g, "233", "156"), "1-3", "2-3")
    sc = g.scene(s, 0)
    mine, theirs, board, button = sc["parts"]
    assert [d["value"] for d in mine["dice"]] == [2, 3, 3]
    assert [d["value"] for d in theirs["dice"]] == ["?", "?", "?"]
    cells = board["cells"]
    assert cells[3]["pieces"] == [{"owner": 0, "shape": "token", "label": "3"}]
    assert cells[7 + 3]["tone"] == "last" and cells[7 + 3]["pieces"][0]["owner"] == 1
    assert cells[1] == {"tone": "muted"} and cells[7 + 4] == {"text": "4", "action": "2-4"}
    assert board["caption"] == "Bid 2 x 3 by Player 2"
    assert "action" in button["choices"][0]
    assert "action" not in g.scene(s, 1)["parts"][3]["choices"][0]   # not seat 1's turn
    assert sc["players"][1]["sub"] == "bids 2x3"
    end = g.apply_action(s, LIAR)
    shown = g.scene(end, 0)["parts"][1]["dice"]
    assert [d["value"] for d in shown] == [1, 5, 6] and shown[0]["held"]   # a wild one counts
    assert "holds" in g.scene(end, 0)["parts"][2]["caption"]


@pytest.mark.parametrize("seed", range(5))
def test_other_dice_never_reach_a_viewer(seed):
    g = LiarsDice(players=3)
    rng = random.Random(seed)
    s = g.initial_state()
    while g.current_player(s) == CHANCE:
        s = g.apply_action(s, g.sample_chance(s, rng))
    s = bid(g, s, g.legal_actions(s)[rng.randrange(6)])
    for viewer in range(3):
        other = g.copy_state(s)
        for seat in range(3):
            if seat != viewer:
                other.dice[seat] = [6 if d != 6 else 5 for d in other.dice[seat]]
        assert json.dumps(g.scene(other, viewer)) == json.dumps(g.scene(s, viewer))
        assert g.observation(other, viewer) == g.observation(s, viewer)
    spectator = g.scene(s, None)["parts"]
    assert [d["value"] for d in spectator[1]["dice"]] == s.dice[1]


def test_rolls_are_private_to_their_owner():
    g = LiarsDice()
    sess = Session(g, [Seat("human"), Seat("bot", "olga")], 5)
    sess.advance()
    first, second = sess.steps[0], sess.steps[1]
    assert first.private == (0,) and second.private == (1,)
    assert second.to_json(1, 0) == {"i": 1, "p": CHANCE, "text": "rolls 3 dice for Player 2",
                                    "hidden": True}
    assert first.to_json(0, 0)["text"].startswith("rolls ")


@pytest.mark.parametrize("players,dice,wild", [(2, 1, True), (3, 2, False), (4, 5, True)])
def test_params_shape_the_game(players, dice, wild):
    g = LiarsDice(players=players, dice=dice, wild=wild)
    assert g.num_players == players and g.total_dice == players * dice
    s = g.initial_state()
    rng = random.Random(1)
    while g.current_player(s) == CHANCE:
        s = g.apply_action(s, g.sample_chance(s, rng))
    assert [len(d) for d in s.dice] == [dice] * players
    assert g.face_odds(4) == (1 / 3 if wild else 1 / 6)


def test_params_are_validated():
    for bad in ({"players": 1}, {"players": 5}, {"dice": 0}, {"dice": 6}):
        with pytest.raises(ValueError):
            LiarsDice(**bad)


def test_rule_cards():
    g = LiarsDice()
    rng = random.Random(0)
    s = bid(g, rolled(g, "255", "136"), "4-5")
    legal = g.legal_actions(s)
    # seat 1 holds one wild 1 for fives: 1 + 3 * 1/3 = 2 expected, the bid says 4
    assert g.card("call-high").fn(g, s, legal, 1, rng) == LIAR
    assert g.card("odds").fn(g, s, legal, 1, rng) == LIAR
    assert g.card("no-overbid").fn(g, s, "5-5", 1)
    assert not g.card("no-overbid").fn(g, s, LIAR, 1)
    assert g.card("small").fn(g, s, legal, 1, rng) == "4-6"
    opening = rolled(g, "255", "136")
    first = g.legal_actions(opening)
    assert g.card("hold").fn(g, opening, first, 0, rng) == "1-5"
    assert g.card("call-high").fn(g, opening, first, 0, rng) is None
    t = bid(g, rolled(g, "255", "136"), "1-6")
    assert g.card("trust").fn(g, t, g.legal_actions(t), 1, rng) == "2-6"  # seat 1 has a 6
    t = bid(g, t, "2-6")
    assert g.card("trust").fn(g, t, g.legal_actions(t), 0, rng) is None   # seat 0 has no 6
    t2 = bid(g, rolled(g, "255", "356"), "1-5")
    assert g.card("trust").fn(g, t2, g.legal_actions(t2), 1, rng) == "2-5"
    bluffs = {g.card("bluff").fn(g, opening, first, 0, random.Random(i)) for i in range(40)}
    assert None in bluffs and bluffs - {None} == {"1-1"}                    # seat 0 holds no 1


def test_odds_policy_believes_the_bidder_a_little():
    g = LiarsDice()
    s = bid(g, rolled(g, "255", "346"), "2-4")
    pol = OddsPolicy(trust=0.5, bluff=0.0)
    counts = pol.count_odds(g, s, 1)
    plain = OddsPolicy(trust=1 / 6, bluff=0.0).count_odds(g, s, 1)
    assert sum(counts[4][1:]) > sum(plain[4][1:])          # more 4s expected after a 4 bid
    assert all(math.isclose(sum(d), 1.0) for d in counts.values())
    assert pol.act(g, s, 1, random.Random(0)) in g.legal_actions(s)


def test_bot_ladder():
    g = LiarsDice()
    olga, randy = g.make_policy("olga"), g.make_policy("randy")
    assert simulate(g, [olga, randy], n=50, seed=1).wins(0) > 40
    n = 400
    for strong, weak in (("anton", "randy"), ("hanna", "anton"), ("olga", "hanna")):
        res = simulate(g, [g.make_policy(strong), g.make_policy(weak)], n=n, seed=3)
        assert res.wins(0) > 0.6 * n, (strong, weak)
    stack = g.make_policy(cards=["call-high", "trust", "hold"])
    assert simulate(g, [stack, g.make_policy("hanna")], n=n, seed=3).wins(0) > 0.55 * n


def test_bots_are_fast():
    g = LiarsDice(players=4, dice=5)
    for b in g.bots:
        t = time.perf_counter()
        for seed in range(10):
            play_logged(g, [g.make_policy(b.id)] * 4, seed)
        assert (time.perf_counter() - t) / 10 < 0.5, b.id


@pytest.mark.parametrize("params", [{}, {"players": 3, "wild": False}, {"players": 4, "dice": 5}])
def test_a_logged_game_replays_the_same_in_a_session(params):
    g = LiarsDice(**params)
    for seed in (3, 11):
        seats = [Seat("bot", cards=["call-high", "hold"])] + [
            Seat("bot", "olga") for _ in range(g.num_players - 1)]
        pols = [g.make_policy(st.bot, cards=st.cards) for st in seats]
        rets, log, timeout = play_logged(g, pols, seed)
        assert not timeout
        sess = Session(LiarsDice(**params), seats, seed)
        sess.advance()
        assert sess.log == log and sess.returns() == rets
        again = Session(LiarsDice(**params), seats, seed, log, strict=True)
        assert again.replay_error is None and again.terminal
