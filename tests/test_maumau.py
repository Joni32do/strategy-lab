"""Mau-Mau: deal, matching, the special cards, variants, hidden hands, bots, replay."""

from __future__ import annotations

import json
import random
import time

import pytest

from strategy_lab.core import CHANCE, Seat, Session
from strategy_lab.core.match import play_logged, simulate
from strategy_lab.games.maumau import (
    DEAL,
    DRAWN,
    OVER,
    PLAY,
    SHUFFLE,
    WISH,
    MauMau,
    MauState,
    code,
    parse,
)


def at(g, hands, top, stock=("9C", "9S", "9D"), turn=0, pile=(), **flags):
    """A PLAY position: hands as card strings, ``top`` on the pile, a short stock."""
    s = MauState(hands=[[parse(c) for c in h] for h in hands],
                 stock=[parse(c) for c in stock],
                 discard=[parse(c) for c in pile] + [parse(top)],
                 turn=turn, phase=PLAY, lacks=[0] * len(hands))
    for k, v in flags.items():
        setattr(s, k, v)
    return s


def dealt(g, seed=1):
    s = g.initial_state()
    assert g.current_player(s) == CHANCE
    return g.apply_action(s, g.sample_chance(s, random.Random(seed)))


def test_card_codes_round_trip():
    assert code(parse("10H")) == "10H" and code(parse("JC")) == "JC"
    assert sorted(code(c) for c in range(32))[:3] == ["10C", "10D", "10H"]


@pytest.mark.parametrize("players,hand", [(2, 5), (3, 5), (4, 6)])
def test_deal_sizes_and_determinism(players, hand):
    g = MauMau(players=players, hand=hand)
    s = dealt(g, 7)
    assert [len(h) for h in s.hands] == [hand] * players
    assert len(s.discard) == 1 and len(s.stock) == 32 - players * hand - 1
    assert sorted(sum(s.hands, []) + s.stock + s.discard) == list(range(32))
    assert g.key(dealt(g, 7)) == g.key(s) and g.key(dealt(g, 8)) != g.key(s)
    assert s.phase == PLAY and s.turn == 0 and g.table_names(0)[0] == "You"


def test_match_suit_or_rank_and_draw_by_choice():
    g = MauMau()
    s = at(g, [["10S", "7H", "9S", "KC"], ["8D"], ["8C"]], "10H")
    assert g.legal_actions(s) == ["10S", "7H", "draw"]
    strict = MauMau(free_draw=False)
    assert strict.legal_actions(s) == ["10S", "7H"]
    stuck = at(g, [["9S"], ["8D"], ["8C"]], "10H")
    assert g.legal_actions(stuck) == ["draw"] == strict.legal_actions(stuck)


def test_a_drawn_card_may_be_played_at_once_or_kept():
    g = MauMau()
    s = at(g, [["9S"], ["8D"], ["8C"]], "10H", stock=["KC", "QH"])   # QH on top of the stock
    s = g.apply_action(s, "draw")
    assert s.phase == DRAWN and g.legal_actions(s) == ["QH", "keep"]
    played = g.apply_action(s, "QH")
    assert played.turn == 1 and code(played.discard[-1]) == "QH"
    kept = g.apply_action(s, "keep")
    assert kept.turn == 1 and parse("QH") in kept.hands[0]
    miss = g.apply_action(at(g, [["9S"], ["8D"], ["8C"]], "10H", stock=["QH", "KC"]), "draw")
    assert miss.phase == PLAY and miss.turn == 1 and parse("KC") in miss.hands[0]
    assert miss.lacks[0] == 1 << 2                         # drew on hearts


def test_seven_makes_the_next_player_take_two_then_play():
    g = MauMau()
    s = g.apply_action(at(g, [["7H", "KC"], ["9D", "QH"], ["8C"]], "10H",
                          stock=["AC", "AS", "AD"]), "7H")
    assert s.turn == 1 and s.penalty == 2 and g.legal_actions(s) == ["take"]
    s = g.apply_action(s, "take")
    assert len(s.hands[1]) == 4 and s.penalty == 0 and s.turn == 1
    assert "draw" in g.legal_actions(s)                     # now an ordinary turn


def test_stacking_sevens_adds_up():
    g = MauMau(stack_sevens=True)
    s = g.apply_action(at(g, [["7H", "KC"], ["7D", "QH"], ["8C"]], "10H",
                          stock=["9C", "9S", "9D", "10C", "10S"]), "7H")
    assert g.legal_actions(s) == ["7D", "take"]
    s = g.apply_action(s, "7D")
    assert s.turn == 2 and s.penalty == 4
    s = g.apply_action(s, "take")
    assert len(s.hands[2]) == 5


def test_eight_skips_and_the_stacking_variant():
    g = MauMau()
    s = g.apply_action(at(g, [["8H", "KC"], ["9D"], ["9C"]], "10H"), "8H")
    assert s.turn == 2
    two = MauMau(players=2)
    s = two.apply_action(at(two, [["8H", "KC"], ["9D"]], "10H"), "8H")
    assert s.turn == 0                                      # two players: play again
    st = MauMau(stack_eights=True)
    s = st.apply_action(at(st, [["8H", "KC"], ["8D", "QS"], ["9C"]], "10H"), "8H")
    assert s.turn == 1 and s.skip and st.legal_actions(s) == ["8D", "wait"]
    passed = st.apply_action(s, "8D")
    assert passed.turn == 2 and passed.skip
    waited = st.apply_action(s, "wait")
    assert waited.turn == 2 and not waited.skip


def test_jack_goes_on_anything_and_sets_a_wish():
    g = MauMau()
    s = g.apply_action(at(g, [["JC", "KC"], ["9H", "9C", "JS"], ["8C"]], "10H"), "JC")
    assert s.phase == WISH and s.turn == 0
    assert g.legal_actions(s) == ["wish-C", "wish-S", "wish-H", "wish-D"]
    s = g.apply_action(s, "wish-H")
    assert s.turn == 1 and g.legal_actions(s) == ["9H", "JS", "draw"]
    no_jj = MauMau(jack_on_jack=False)
    s2 = no_jj.apply_action(no_jj.apply_action(
        at(no_jj, [["JC", "KC"], ["9H", "9C", "JS"], ["8C"]], "10H"), "JC"), "wish-H")
    assert no_jj.legal_actions(s2) == ["9H", "draw"]


def test_a_jack_turned_up_at_the_start_counts_as_its_own_suit():
    g = MauMau()
    s = at(g, [["9C", "9H", "JS"], ["8D"], ["8C"]], "JC")
    assert g.legal_actions(s) == ["9C", "JS", "draw"]


def test_ace_must_be_followed_and_cannot_be_the_last_card():
    g = MauMau()
    s = g.apply_action(at(g, [["AH", "KH", "9S"], ["9D"], ["9C"]], "10H"), "AH")
    assert s.turn == 0 and s.ace and g.legal_actions(s) == ["KH"]
    s = g.apply_action(at(g, [["AH", "9S"], ["9D"], ["9C"]], "10H", stock=["9C", "QH"]), "AH")
    assert g.legal_actions(s) == ["draw"]
    s = g.apply_action(s, "draw")                           # drawn QH fits, but the turn ends
    assert s.turn == 1 and s.phase == PLAY
    last = g.apply_action(at(g, [["AH"], ["9D"], ["9C"]], "10H"), "AH")
    assert last.phase == PLAY and g.legal_actions(last) == ["draw"]
    assert len(g.apply_action(last, "draw").hands[0]) == 1


def test_ace_variants_may_and_off():
    may = MauMau(aces="may")
    s = may.apply_action(at(may, [["AH", "KH"], ["9D"], ["9C"]], "10H"), "AH")
    assert may.legal_actions(s) == ["KH", "stop"]
    assert may.apply_action(s, "stop").turn == 1
    won = may.apply_action(at(may, [["AH"], ["9D"], ["9C"]], "10H"), "AH")
    assert won.phase == OVER and may.returns(won) == [1.0, -1.0, -1.0]
    off = MauMau(aces="off")
    assert off.apply_action(at(off, [["AH", "KH"], ["9D"], ["9C"]], "10H"), "AH").turn == 1


def test_first_out_wins():
    g = MauMau()
    s = g.apply_action(at(g, [["9D"], ["9H", "KC"], ["8C"]], "10H", turn=1), "9H")
    assert g.is_terminal(s) is False
    s = g.apply_action(at(g, [["9D", "KC"], ["9H"], ["8C"]], "10H", turn=1), "9H")
    assert g.is_terminal(s) and g.returns(s) == [-1.0, 1.0, -1.0]


def test_empty_stock_is_reshuffled_from_the_pile_at_a_chance_node():
    g = MauMau()
    s = at(g, [["9S", "QD"], ["9D"], ["8C"]], "10H", stock=["KH"], pile=["7C", "8S", "AD"])
    s = g.apply_action(s, "draw")                           # takes the last stock card
    assert s.phase == SHUFFLE and g.current_player(s) == CHANCE and s.resume == DRAWN
    s = g.apply_action(s, 12345)
    assert s.phase == DRAWN and code(s.discard[-1]) == "10H"
    assert sorted(code(c) for c in s.stock) == ["7C", "8S", "AD"]
    assert g.privacy(s, 1, CHANCE) == ()


def test_seven_penalty_continues_after_a_reshuffle():
    g = MauMau()
    s = at(g, [["9S"], ["QD"], ["8C"]], "7H", stock=["KH"], pile=["7C", "8S", "AD"],
           turn=1, penalty=2)
    s = g.apply_action(s, "take")
    assert s.phase == SHUFFLE and s.owed == 1
    s = g.apply_action(s, 99)
    assert len(s.hands[1]) == 3 and s.owed == 0 and s.phase == PLAY and s.turn == 1


def test_a_stuck_table_ends_and_the_fewest_cards_win():
    g = MauMau()
    s = at(g, [["9S"], ["9D", "8D"], ["8C", "KC"]], "10H", stock=[])
    for _ in range(3):
        assert g.legal_actions(s) == ["pass"]
        s = g.apply_action(s, "pass")
    assert g.is_terminal(s) and g.returns(s) == [1.0, -1.0, -1.0]
    tie = at(g, [["9S"], ["9D"], ["8C", "KC"]], "10H", stock=[])
    for _ in range(3):
        tie = g.apply_action(tie, "pass")
    assert g.returns(tie) == [0.0, 0.0, -1.0]


def test_params_are_validated():
    with pytest.raises(ValueError):
        MauMau(players=5)
    with pytest.raises(ValueError):
        MauMau(hand=4)
    with pytest.raises(ValueError):
        MauMau(aces="twice")
    assert MauMau(players=4).others == ("Left", "Across", "Right")


def swap(g, s, a, b):
    t = g.copy_state(s)
    t.hands[a], t.hands[b] = t.hands[b], t.hands[a]
    t.stock = t.stock[::-1]
    return t


@pytest.mark.parametrize("seed", range(6))
def test_other_hands_and_the_stock_never_reach_a_viewer(seed):
    g = MauMau()
    sess = Session(g, [Seat("bot", "steffi") for _ in range(3)], seed)
    sess.advance(limit=1 + 2 * seed)
    s = sess.state
    if g.is_terminal(s) or s.phase in (DEAL, SHUFFLE):
        pytest.skip("no live decision at this step")
    for viewer in range(3):
        a, b = [x for x in range(3) if x != viewer]
        if len(s.hands[a]) != len(s.hands[b]):
            continue
        other = swap(g, s, a, b)
        assert json.dumps(g.scene(other, viewer)) == json.dumps(g.scene(s, viewer))
        assert g.observation(other, viewer) == g.observation(s, viewer)
    table = g.scene(s, 0)["parts"][0]
    assert "hands" not in table and len(table["hand"]) == len(s.hands[0])
    spectator = g.scene(s, None)["parts"][0]
    assert [len(h) for h in spectator["hands"]] == [len(h) for h in s.hands]


def test_draws_and_the_deal_are_private_plays_are_public():
    g = MauMau()
    sess = Session(g, [Seat("human"), Seat("bot", "randy"), Seat("bot", "randy")], 2)
    sess.advance()
    deal = sess.steps[0]
    assert deal.private == () and deal.to_json(0, 0)["hidden"]
    assert "seed" in deal.to_json(0, None)["text"]
    sess.act("draw")
    step = sess.steps[-1]
    assert step.private == (0,) and step.text.startswith("draws ")
    assert step.to_json(1, 1) == {"i": 1, "p": 0, "text": "draws a card", "hidden": True}


def test_clickable_cards_and_controls_match_the_legal_actions():
    g = MauMau()
    s = g.apply_action(at(g, [["JC", "KC"], ["9H"], ["8C"]], "10H"), "JC")
    parts = g.scene(s, 0)["parts"]
    controls = parts[1]
    assert controls["view"] == "grid" and controls["rows"] == 1 and controls["cols"] == 5
    assert [c.get("action") for c in controls["cells"][1:]] == g.legal_actions(s)
    s = at(g, [["10S", "7H", "9S"], ["8D"], ["8C"]], "10H")
    parts = g.scene(s, 0)["parts"]
    clickable = {c["action"] for c in parts[0]["hand"] if "action" in c}
    clickable |= {c["action"] for c in parts[1]["cells"] if "action" in c}
    assert clickable == set(g.legal_actions(s))
    assert all("action" not in c for c in g.scene(s, 1)["parts"][0]["hand"])
    assert g.scene(s, 0)["players"][0]["active"] and g.scene(s, 0)["players"][0]["score"] == 3


def test_rule_cards():
    g = MauMau()
    rng = random.Random(0)
    s = at(g, [["JC", "10S", "9H", "KH", "AH"], ["8D", "9D"], ["8C"]], "10H")
    legal = g.legal_actions(s)
    assert g.card("no-draw").fn(g, s, "draw", 0)
    assert g.card("save-jack").fn(g, s, "JC", 0) and not g.card("save-jack").fn(g, s, "10S", 0)
    assert g.card("main-suit").fn(g, s, legal, 0, rng) in ("9H", "KH", "AH")
    assert g.card("double").fn(g, s, legal, 0, rng) == "AH"          # KH can follow
    assert g.card("attack").fn(g, s, legal, 0, rng) is None          # no 7 or 8 in hand
    w = g.apply_action(s, "JC")
    assert g.card("wish-long").fn(g, w, g.legal_actions(w), 0, rng) == "wish-H"
    s.lacks[1] = 1 << 1                                              # next drew on spades
    assert g.card("switch").fn(g, s, legal, 0, rng) == "10S"
    short = at(g, [["7H", "8H", "KH"], ["9D"], ["9C", "8C"]], "10H")
    assert g.card("attack").fn(g, short, g.legal_actions(short), 0, rng) == "7H"


def test_bot_ladder():
    two = MauMau(players=2)
    res = simulate(two, [two.make_policy("klara"), two.make_policy("randy")], n=50, seed=1)
    assert res.wins(0) > 40
    g = MauMau()
    n = 400
    assert simulate(g, [g.make_policy("emil"), g.make_policy("randy")], n=n, seed=2).wins(0) > 0.7 * n
    assert simulate(g, [g.make_policy("steffi"), g.make_policy("emil")], n=n, seed=2).wins(0) > 0.37 * n
    assert simulate(g, [g.make_policy("klara"), g.make_policy("steffi")], n=n, seed=2).wins(0) > 0.35 * n


def test_bots_are_fast():
    g = MauMau()
    for b in g.bots:
        t = time.perf_counter()
        for seed in range(10):
            play_logged(g, [g.make_policy(b.id)] * 3, seed)
        assert (time.perf_counter() - t) / 10 < 0.5, b.id


@pytest.mark.parametrize("params", [{}, {"players": 2, "stack_sevens": True},
                                    {"players": 4, "stack_eights": True, "aces": "may",
                                     "jack_on_jack": False, "hand": 6, "free_draw": False}])
def test_a_logged_game_replays_the_same_in_a_session(params):
    g = MauMau(**params)
    for seed in (3, 11):
        seats = [Seat("bot", cards=["no-draw", "double"])] + [
            Seat("bot", "klara") for _ in range(g.num_players - 1)]
        pols = [g.make_policy(st.bot, cards=st.cards) for st in seats]
        rets, log, timeout = play_logged(g, pols, seed)
        assert not timeout
        sess = Session(MauMau(**params), seats, seed)
        sess.advance()
        assert sess.log == log and sess.returns() == rets
        again = Session(MauMau(**params), seats, seed, log, strict=True)
        assert again.replay_error is None and again.terminal
