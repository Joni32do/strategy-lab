"""The Strategy Lab: logged games replay exactly, weights vote, highlights."""

import random

import pytest

from strategy_lab.core import registry
from strategy_lab.core.match import LabGame, highlights, lab_run, play_logged
from strategy_lab.core.policy import WeightedPolicy
from strategy_lab.core.session import Seat, Session
from strategy_lab.web.app import create_app


@pytest.fixture()
def client(tmp_path):
    return create_app(tmp_path, dev=True).test_client()


@pytest.mark.parametrize("gid", ["pig", "tictactoe", "connect4", "nim", "maedn"])
def test_a_logged_game_replays_the_same_in_a_session(gid):
    game = registry.create(gid)
    cards = [c.id for c in game.cards()][:2]
    bot = game.bots[-1].id
    for seed in (3, 11):
        seats = [Seat("bot", cards=cards)] + [Seat("bot", bot) for _ in range(game.num_players - 1)]
        pols = [game.make_policy(st.bot, cards=st.cards) for st in seats]
        rets, log, _ = play_logged(game, pols, seed)
        sess = Session(registry.create(gid), [Seat.from_json(st.to_json()) for st in seats], seed)
        sess.advance()
        assert sess.log == log
        assert sess.returns() == rets
        # ... and the browser's frame-by-frame replay applies cleanly.
        again = Session(registry.create(gid), seats, seed, log)
        assert again.replay_error is None and again.terminal


def test_weights_add_up_and_a_zero_weight_card_is_ignored():
    game = registry.create("pig")
    card_ids = [c.id for c in game.cards()]
    pol = game.make_policy(weights={card_ids[0]: 2.0, card_ids[1]: 0.0, "nope": 5.0})
    assert isinstance(pol, WeightedPolicy)
    assert [c.id for c, _ in pol.weighted] == [card_ids[0]]
    s = game.initial_state()
    while game.current_player(s) < 0:
        s = game.apply_action(s, game.sample_chance(s, random.Random(1)))
    legal, total = pol.scores(game, s, game.current_player(s), random.Random(1))
    assert len(legal) == len(total)
    assert pol.act(game, s, game.current_player(s), random.Random(1)) in legal


def test_a_weights_seat_round_trips_and_replays():
    game = registry.create("pig")
    w = {c.id: 1.0 for c in game.cards()[:2]}
    seat = Seat.from_json({"kind": "bot", "weights": w})
    assert seat.custom and seat.to_json()["weights"] == w
    rets, log, _ = play_logged(game, [game.make_policy(weights=w), game.make_policy(game.bots[0].id)], 5)
    sess = Session(game, [seat, Seat("bot", game.bots[0].id)], 5)
    sess.advance()
    assert sess.log == log and sess.returns() == rets


def test_lab_run_rotates_seats_and_seeds():
    game = registry.create("tictactoe")
    games = lab_run(game, lambda: game.make_policy("random"), lambda: game.make_policy(game.bots[0].id), 6, 40)
    assert [g.seat for g in games] == [0, 1, 0, 1, 0, 1]
    assert [g.seed for g in games] == list(range(40, 46))


def _g(i, mine, other, steps):
    return LabGame(i, i, 0, [mine, other], steps, False, [])


def test_highlights_pick_distinct_games_with_reasons():
    games = [_g(0, 50, 48, 30), _g(1, 50, 10, 20), _g(2, 40, 50, 25), _g(3, 5, 50, 12), _g(4, 50, 49, 60)]
    tags = dict(highlights(games))
    assert tags["Closest win"].index == 4          # +1, and the longer of the +1/+2 wins
    assert tags["Closest loss"].index == 2
    assert tags["Biggest win"].index == 1
    assert tags["Worst loss"].index == 3
    assert len({g.index for g in tags.values()}) == len(tags)


def test_win_or_lose_games_skip_close_games():
    games = [_g(0, 1, -1, 9), _g(1, -1, 1, 7), _g(2, 0, 0, 9), _g(3, 1, -1, 5)]
    tags = dict(highlights(games))
    assert "Closest win" not in tags
    assert tags["Fastest win"].index == 3 and tags["Draw"].index == 2


def test_lab_api_returns_stats_and_replayable_highlights(client):
    cards = [c["id"] for c in client.get("/api/games/pig").get_json()["cards"]][:2]
    r = client.post("/api/lab", json={"game": "pig", "strategy": {"mode": "cards", "stack": cards},
                                      "bot": "tim", "n": 20, "seed": 7})
    assert r.status_code == 200
    d = r.get_json()
    st = d["stats"]
    assert st["n"] == 20 and st["wins"] + st["draws"] + st["losses"] == 20 and len(st["outcomes"]) == 20
    assert d["highlights"]
    for hl in d["highlights"]:
        p = client.post("/api/play", json={"game": "pig", "seed": hl["seed"], "seats": hl["seats"],
                                           "log": hl["log"], "mode": "none", "record": False}).get_json()
        assert p["terminal"] and p["returns"] == hl["returns"]
    w = client.post("/api/lab", json={"game": "pig", "strategy": {"mode": "weights", "weights": {cards[0]: 2}},
                                      "n": 4}).get_json()
    assert w["highlights"][0]["seats"][w["highlights"][0]["seat"]]["weights"] == {cards[0]: 2.0}
