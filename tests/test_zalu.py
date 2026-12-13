"""Zalu: the published rules as a checklist (examples from the rulebook)."""

from __future__ import annotations

import json
import math
import random

from strategy_lab.core import CHANCE
from strategy_lab.core.match import simulate
from strategy_lab.games.zalu import (
    COLORS, FLOOR, MARKER, Zalu, bit, floor_penalty, full_rows, tile_points, wall_col,
    wall_color)

BLUE, YELLOW, RED, BLACK, WHITE = range(5)


def make(players=2):
    return Zalu(players=players)


def offer(g, factories, center=(), marker=True, turn=0):
    """A state in the take stage with the given factory contents (color lists)."""
    s = g.initial_state()
    for i, tiles in enumerate(factories):
        for k in tiles:
            s.factories[i][k] += 1
            s.bag[k] -= 1
    for k in center:
        s.center[k] += 1
        s.bag[k] -= 1
    s.filled = 4 * g.num_factories
    s.stage = "take"
    s.marker_in_center = marker
    s.turn = s.to_move = s.starter = turn
    return s


def wall_of(*cells):
    w = 0
    for r, c in cells:
        w |= bit(r, c)
    return w


def run(g, s, *actions):
    for a in actions:
        s = g.apply_action(s, a)
    return s


# ------------------------------------------------------------------- the wall
def test_wall_has_each_color_once_per_row_and_column():
    for r in range(5):
        assert sorted(wall_color(r, c) for c in range(5)) == list(range(5))
        for k in range(5):
            assert wall_color(r, wall_col(r, k)) == k
    for c in range(5):
        assert sorted(wall_color(r, c) for r in range(5)) == list(range(5))


def test_scoring_examples_from_the_rulebook():
    assert tile_points(wall_of((0, 0)), 0, 0) == 1                       # lone tile
    assert tile_points(wall_of((1, 1), (1, 2), (1, 3)), 1, 2) == 3       # 3 in a row
    assert tile_points(wall_of((0, 2), (1, 2), (2, 2)), 2, 2) == 3       # 3 in a column
    w = wall_of((2, 0), (2, 1), (2, 2), (2, 3), (1, 2), (3, 2))
    assert tile_points(w, 2, 2) == 7                                     # 4 across + 3 down
    assert tile_points(wall_of((0, 0), (0, 2)), 0, 2) == 1               # a gap breaks links


def test_floor_penalties():
    assert FLOOR == (1, 1, 2, 2, 2, 3, 3)
    assert floor_penalty(5) == 8        # Peter: 4 tiles and the marker cost 8
    assert floor_penalty(7) == 14


# --------------------------------------------------------------------- setup
def test_factory_count_and_fill():
    for players, factories in ((2, 5), (3, 7), (4, 9)):
        g = make(players)
        s = g.initial_state()
        assert len(s.factories) == factories and sum(s.bag) == 100
        rng = random.Random(1)
        draws = 0
        while g.current_player(s) == CHANCE:
            s = g.apply_action(s, g.sample_chance(s, rng))
            draws += 1
        assert draws == 4 * factories
        assert all(sum(f) == 4 for f in s.factories)
        assert sum(s.bag) == 100 - 4 * factories
        assert s.stage == "take" and s.marker_in_center and s.to_move == 0


def test_the_bag_has_a_memory():
    g = make()
    s = g.initial_state()
    first = dict(g.chance_outcomes(s))
    assert math.isclose(sum(first.values()), 1) and math.isclose(first["red"], 0.2)
    s = g.apply_action(s, "red")
    second = dict(g.chance_outcomes(s))
    assert math.isclose(second["red"], 19 / 99) and second["red"] < second["blue"]


def test_empty_bag_refills_from_the_lid():
    g = make()
    s = g.initial_state()
    s.bag = [1, 0, 0, 0, 0]
    s.lid = [0, 0, 5, 0, 0]
    s = g.apply_action(s, "blue")
    assert s.bag == [0, 0, 5, 0, 0] and s.lid == [0] * 5
    assert [o for o, _ in g.chance_outcomes(s)] == ["red"]


def test_out_of_tiles_starts_the_round_with_what_is_there():
    g = make()
    s = g.initial_state()
    s.bag = [2, 0, 0, 0, 0]
    s = run(g, s, "blue", "blue")
    assert s.stage == "take" and s.factories[0][BLUE] == 2 and sum(map(sum, s.factories)) == 2


# ------------------------------------------------------------- factory offer
def test_take_from_factory_moves_the_rest_to_the_center():
    g = make()
    s = offer(g, [[BLACK, BLACK, RED, YELLOW]])
    assert set(g.legal_actions(s)) == {"f1:black", "f1:red", "f1:yellow"}
    s = g.apply_action(s, "f1:black")
    assert s.held == (BLACK, 2) and s.stage == "place"
    assert s.factories[0] == [0] * 5 and s.center[RED] == 1 and s.center[YELLOW] == 1


def test_first_center_pick_takes_the_marker():
    g = make()
    s = offer(g, [[BLUE] * 4, [BLACK] * 4], center=[RED, RED, RED, YELLOW])
    s = run(g, s, "c:red", "line3")
    assert s.floors[0] == [MARKER] and s.next_starter == 0 and not s.marker_in_center
    s = run(g, s, "c:yellow", "line1")
    assert s.floors[1] == []


def test_placement_rules():
    g = make()
    s = offer(g, [[YELLOW, YELLOW, RED, RED]])
    s.walls[0] = wall_of((1, wall_col(1, YELLOW)), (2, wall_col(2, YELLOW)))
    s.line_color[0][3], s.line_count[0][3] = BLUE, 1
    s = g.apply_action(s, "f1:yellow")
    # Andrea's example: only line 1 (excess to the floor), line 5, or the floor.
    assert g.legal_actions(s) == ["line1", "line5", "floor"]
    after = g.apply_action(s, "line1")
    assert after.line_count[0][0] == 1 and after.floors[0] == [YELLOW]
    after = g.apply_action(s, "floor")
    assert after.floors[0] == [YELLOW, YELLOW]


def test_full_floor_sends_tiles_to_the_lid():
    g = make()
    s = offer(g, [[RED] * 4, [BLUE, BLUE, YELLOW, YELLOW]])
    s.floors[0] = [BLACK] * 6
    s = run(g, s, "f1:red", "floor")
    assert len(s.floors[0]) == 7 and s.lid[RED] == 3


# -------------------------------------------------------------- wall tiling
def test_wall_tiling_scores_and_clears():
    g = make()
    s = offer(g, [[RED, BLUE, BLUE, BLUE]], marker=False)
    s.line_color[0][1], s.line_count[0][1] = RED, 1     # one red short
    s.line_color[0][2], s.line_count[0][2] = YELLOW, 1  # stays incomplete
    s.scores = [3, 0]
    s = run(g, s, "f1:red", "line2")                    # completes line 2
    s = run(g, s, "c:blue", "floor")                    # player 2 empties the center
    assert s.stage == "fill" and s.round == 2
    assert s.walls[0] == bit(1, wall_col(1, RED))
    assert s.scores[0] == 3 + 1
    assert s.line_count[0][1] == 0 and s.line_count[0][2] == 1
    assert s.lid[RED] == 1                              # the second red of line 2
    assert s.scores[1] == 0 and s.lid[BLUE] == 3       # never below 0; floor tiles to the lid
    assert s.report[0]["gain"] == 1


def test_marker_holder_starts_next_round():
    g = make()
    s = offer(g, [[RED] * 4], center=[BLUE])
    s = run(g, s, "f1:red", "line4", "c:blue", "line1")
    assert s.starter == 1 and s.turn == 1


def test_game_ends_after_a_full_row_with_bonuses():
    g = make()
    s = offer(g, [[WHITE] * 4], marker=False)
    s.walls[0] = wall_of(*((0, c) for c in range(5) if c != wall_col(0, BLUE)))
    s.walls[0] |= wall_of(*((r, 0) for r in range(1, 5)))            # column 0 full
    s.line_color[0][0], s.line_count[0][0] = BLUE, 1                    # completes row 0
    s.scores = [10, 10]
    s = run(g, s, "f1:white", "floor")
    assert g.is_terminal(s)
    assert full_rows(s.walls[0]) == 1
    # row 0: blue placed at col 0, links 5 across and 5 down = 10; floor -1-1-2-2 = -6.
    assert s.bonus[0] == 2 + 7
    assert s.scores[0] == 10 + 10 - 6 + 9
    assert g.returns(s) == [1.0, -1.0]


def test_tie_goes_to_more_full_rows():
    g = make()
    s = g.initial_state()
    s.scores = [20, 20]
    s.walls[1] = wall_of(*((0, c) for c in range(5)))
    s.over = True
    assert g.returns(s) == [-1.0, 1.0]
    s.walls[1] = 0
    assert g.returns(s) == [0.0, 0.0]


# ------------------------------------------------------------ whole games
def test_random_games_end_and_scenes_serialize():
    for players in (2, 3, 4):
        g = make(players)
        rng = random.Random(players)
        s = g.initial_state()
        while not g.is_terminal(s):
            if g.current_player(s) == CHANCE:
                a = g.sample_chance(s, rng)
            else:
                a = rng.choice(g.legal_actions(s))
            s = g.apply_action(s, a)
            json.dumps(g.scene(s, 0))
        assert sum(s.bag) + sum(s.lid) + sum(map(sum, s.line_count)) + sum(
            bin(w).count("1") for w in s.walls) == 100


def test_tiles_are_conserved_every_step():
    g = make(3)
    rng = random.Random(7)
    s = g.initial_state()
    while not g.is_terminal(s):
        held = s.held[1] if s.held else 0
        floors = sum(1 for f in s.floors for k in f if k != MARKER)
        total = (sum(s.bag) + sum(s.lid) + sum(map(sum, s.factories)) + sum(s.center)
                 + sum(map(sum, s.line_count)) + sum(bin(w).count("1") for w in s.walls)
                 + floors + held)
        assert total == 100
        a = g.sample_chance(s, rng) if g.current_player(s) == CHANCE else rng.choice(
            g.legal_actions(s))
        s = g.apply_action(s, a)


def test_scene_offers_the_legal_actions():
    g = make()
    s = offer(g, [[RED, RED, BLUE, BLUE]], center=[YELLOW])
    part = g.scene(s, 0)["parts"][0]
    actions = {t["action"] for f in part["factories"] for t in f} | {
        t["action"] for t in part["center"]}
    assert actions == set(g.legal_actions(s))
    s = g.apply_action(s, "f1:red")
    board = g.scene(s, 0)["parts"][0]["boards"][0]
    shown = {line["action"] for line in board["lines"] if line.get("action")} | {
        board["floorAction"]}
    assert shown == set(g.legal_actions(s))
    assert COLORS[s.held[0]] == "red"


def test_bot_ladder():
    g = make()
    r = simulate(g, [g.make_policy("mo"), g.make_policy("randy")], n=20).to_json()
    assert r["wins"][0] >= 18
    r = simulate(g, [g.make_policy("mo"), g.make_policy("gus")], n=60, seed=3).to_json()
    assert r["wins"][0] > r["wins"][1]
