"""Zalu: draft tiles from shared factories, tile your wall, avoid the floor.

The lab's name for Azul (Michael Kiesling, Plan B Games, 2017), a private
tribute. It follows the published Plan B Games rules (linked in the
rulebook), colored wall side, for two to four players.

The table
---------
A bag holds 100 tiles, 20 of each of five colors. Each round fills the
factory displays (5, 7 or 9 for 2, 3, 4 players) with four tiles each from
the bag. Every player has five pattern lines (sizes 1..5), a 5x5 wall and a
floor line of seven spaces.

A round
-------
1. **Factory offer.** Take every tile of one color from one factory (the
   rest slides to the center) or from the center (the first to do so also
   takes the starting player marker onto their floor). Put the tiles into
   one pattern line: same color only, never a color that the matching wall
   row already holds. Tiles that do not fit fall to the floor.
2. **Wall tiling.** Every full pattern line moves one tile to the wall and
   scores it at once: the horizontal run through it plus the vertical run
   through it (a lone tile scores 1). Floor tiles cost 1 1 2 2 2 3 3.
3. **Next round.** Whoever holds the marker starts. An empty bag is refilled
   from the discarded tiles in the box lid.

The game ends after the round in which somebody completes a horizontal wall
row. Bonuses: 2 per full row, 7 per full column, 10 per color placed five
times. Most points wins, ties go to more full rows.

Modelling choices
-----------------
* **One chance node per tile.** Filling the factories is 20, 28 or 36 draws
  from the bag, each with probability ``count / bag size``. The bag has a
  memory, unlike a die: every draw changes the odds of the next one.
* **Two decisions per turn.** Taking tiles and placing them are separate
  actions (``"f3:red"`` or ``"c:red"``, then ``"line2"`` or ``"floor"``),
  the same two steps the rulebook describes. Wall tiling is automatic.
* **Floor overflow.** Tiles beyond the seventh floor space go to the lid, as
  in the rules. If the marker finds a full floor it costs nothing, but its
  holder still starts the next round.
* **No center pick.** If no one takes from the center in a round, the same
  player starts again (the rules do not cover this case).
* Returns are win (+1), draw (0) or loss (-1) from the final scores, ties
  broken by full rows.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from strategy_lab.core import (
    CHANCE, Bot, Challenge, Model, Param, Rulebook, Trivia, avoid, pick, scene,
)
from strategy_lab.core.game import Action
from strategy_lab.families.dice import DiceGame, DiceState

COLORS = ("blue", "yellow", "red", "black", "white")
SIZE = 5
TILES_PER_COLOR = 20
PER_FACTORY = 4
FACTORIES = {2: 5, 3: 7, 4: 9}
FLOOR = (1, 1, 2, 2, 2, 3, 3)       # penalty of each floor space, left to right
MARKER = -1                          # the starting player marker on a floor
ROW_BONUS, COL_BONUS, COLOR_BONUS = 2, 7, 10
FLOOR_ACTION = "floor"
CENTER = "c"


def wall_col(row: int, color: int) -> int:
    """Column of ``color`` in wall row ``row`` (each row shifts one to the right)."""
    return (color + row) % SIZE


def wall_color(row: int, col: int) -> int:
    return (col - row) % SIZE


def bit(row: int, col: int) -> int:
    return 1 << (row * SIZE + col)


def has(wall: int, row: int, col: int) -> bool:
    return bool(wall & bit(row, col))


def runs(wall: int, row: int, col: int) -> tuple[int, int]:
    """Lengths of the horizontal and vertical runs through ``(row, col)``."""
    def run(dr: int, dc: int) -> int:
        n, r, c = 0, row + dr, col + dc
        while 0 <= r < SIZE and 0 <= c < SIZE and has(wall, r, c):
            n, r, c = n + 1, r + dr, c + dc
        return n
    return 1 + run(0, -1) + run(0, 1), 1 + run(-1, 0) + run(1, 0)


def tile_points(wall: int, row: int, col: int) -> int:
    """Points for a tile placed at ``(row, col)`` on ``wall`` (which already holds it)."""
    h, v = runs(wall, row, col)
    if h == 1 and v == 1:
        return 1
    return (h if h > 1 else 0) + (v if v > 1 else 0)


def full_rows(wall: int) -> int:
    return sum(all(has(wall, r, c) for c in range(SIZE)) for r in range(SIZE))


def full_cols(wall: int) -> int:
    return sum(all(has(wall, r, c) for r in range(SIZE)) for c in range(SIZE))


def full_colors(wall: int) -> int:
    return sum(all(has(wall, r, wall_col(r, k)) for r in range(SIZE)) for k in range(SIZE))


def floor_penalty(n: int) -> int:
    return sum(FLOOR[:n])


def take_action(source: int, color: int) -> str:
    """``source`` is a factory index or ``-1`` for the center."""
    where = CENTER if source < 0 else f"f{source + 1}"
    return f"{where}:{COLORS[color]}"


def parse_take(a: Action) -> tuple[int, int]:
    """``"f3:red"`` -> ``(2, 2)``; ``"c:red"`` -> ``(-1, 2)``."""
    where, color = str(a).split(":")
    return (-1 if where == CENTER else int(where[1:]) - 1), COLORS.index(color)


def line_action(line: int) -> str:
    return f"line{line + 1}"


def parse_place(a: Action) -> int | None:
    """``"line2"`` -> ``1``; ``"floor"`` -> ``None``."""
    return None if a == FLOOR_ACTION else int(str(a)[4:]) - 1


@dataclass
class Plan:
    """One take and placement, evaluated for the rule cards."""

    take: str | None
    place: str
    color: int
    line: int | None
    #: Tiles (and the marker) that land on the floor.
    floor: int
    #: The pattern line is full after this move.
    completes: bool
    #: Points the wall tile scores when this line is tiled (0 for the floor).
    points: int
    tiles: int
    #: Tiles in the pattern line after this move.
    after: int = 0


@dataclass(kw_only=True)
class ZaluState(DiceState):
    bag: list[int] = field(default_factory=lambda: [TILES_PER_COLOR] * SIZE)
    lid: list[int] = field(default_factory=lambda: [0] * SIZE)
    #: ``factories[i][color]``: tile counts on factory display ``i``.
    factories: list[list[int]]
    center: list[int] = field(default_factory=lambda: [0] * SIZE)
    marker_in_center: bool = False
    #: ``line_color[seat][line]`` (-1: empty) and ``line_count[seat][line]``.
    line_color: list[list[int]]
    line_count: list[list[int]]
    #: Wall of each seat as a 25-bit mask (bit ``row * 5 + col``).
    walls: list[int]
    #: Floor line of each seat: colors left to right, ``MARKER`` for the marker.
    floors: list[list[int]]
    scores: list[int]
    #: Seat that starts this round, and the one that took the marker for the next.
    starter: int = 0
    next_starter: int = -1
    #: ``"fill"`` (chance), ``"take"`` or ``"place"``.
    stage: str = "fill"
    #: Tiles drawn so far this round.
    filled: int = 0
    #: ``(color, count)`` taken this turn and not yet placed.
    held: tuple[int, int] | None = None
    round: int = 1
    #: Per seat, what the last wall tiling did: ``{"gain", "loss", "tiles"}``.
    report: list[dict] = field(default_factory=list)
    #: Per seat, the end-of-game bonus (empty until the end).
    bonus: list[int] = field(default_factory=list)
    over: bool = False


class Zalu(DiceGame):
    id = "zalu"
    name = "Zalu"
    icon = "gem"
    tagline = "Draft tiles from a shared bag. Every pick changes what is left."
    chapter = "dice-and-choice"
    order = 50
    concepts = ("probability", "independence", "expected-value", "markov-property",
                "luck-vs-skill", "rule-cards", "policy")
    num_players = 2
    max_steps = 3000

    family_id = "drafting"
    family_name = "Drafting games"
    family_blurb = ("Players take from a shared offer that chance refills. What you take, "
                    "your rivals cannot, and the bag remembers every draw.")

    params = {
        "players": Param(2, "Players", "How many players share the factories.", min=2, max=4),
    }

    rulebook = Rulebook(
        summary="Tile the wall of the royal palace. Take tiles of one color from the factory "
                "displays, fill your pattern lines, and move full lines to your wall for "
                "points. Tiles you cannot use fall to the floor and cost points.",
        steps=(
            ("Setup", "The bag holds 100 tiles, 20 of each color. Each round, 5, 7 or 9 "
                      "factory displays (2, 3 or 4 players) get 4 tiles each from the bag."),
            ("Take", "On your turn take every tile of one color, either from one factory "
                     "(the rest of that factory slides to the center) or from the center. "
                     "The first player to take from the center also takes the starting "
                     "player marker and puts it on their floor line."),
            ("Place", "Put the tiles into one of your five pattern lines (sizes 1 to 5). A "
                      "line holds one color only, and never a color its wall row already "
                      "has. Tiles that do not fit, or that you choose not to place, go to "
                      "the floor line."),
            ("Wall tiling", "When the factories and the center are empty, every full pattern "
                            "line moves one tile to its color's space on the wall. A lone "
                            "tile scores 1. Otherwise it scores the tiles linked to it in its "
                            "row (if any) plus those linked in its column (if any). The rest "
                            "of the line goes to the box lid."),
            ("Floor", "Floor tiles cost 1, 1, 2, 2, 2, 3, 3 points from left to right. Your "
                      "score never drops below 0. The marker counts as a tile and its "
                      "holder starts the next round."),
            ("End", "The game ends after the round in which a player completes a horizontal "
                    "wall row. Bonus: 2 per full row, 7 per full column, 10 per color placed "
                    "five times. Most points wins. Ties go to more full rows."),
        ),
        extra=(
            ("Two clicks", "Taking and placing are two separate decisions here: first click "
                           "a tile in a factory or the center, then a pattern line or the "
                           "floor."),
            ("The bag", "The bag is a chance node per tile. Unlike dice, it remembers: "
                        "when the lid refills it, the colors you all discarded come back."),
            ("Starting player", "Seat 0 starts. Officially the player who most recently "
                                "visited Portugal does."),
            ("No center pick", "If nobody takes from the center in a round, the same player "
                               "starts the next round. The rules do not cover this."),
            ("Variant", "The gray wall of the variant (free placement) is not included."),
        ),
        source="https://tesera.ru/images/items/1108676/EN-Azul-Rules.pdf",
    )

    trivia = Trivia(
        names=(
            ("Azul", "original name"),
        ),
        variants=(
            ("Stained Glass of Sintra", "A late 2018 sequel with two-sided stained-glass "
                                        "panes and a movement pawn."),
            ("Summer Pavilion", "A late 2019 sequel with a wild color that changes each "
                                "round."),
            ("Queen's Garden", "A 2022 sequel with hexagonal tiles."),
            ("Azul Duel", "A 2025 version built for two players."),
        ),
        facts=(
            ("Designer", "Michael Kiesling designed Azul. Plan B Games published it in 2017."),
            ("Name", "The tiles follow Portuguese azulejos. Azul is Portuguese for blue."),
            ("Award", "Azul won the Spiel des Jahres in 2018."),
        ),
        source="https://en.wikipedia.org/wiki/Azul_(board_game)",
    )

    models = (
        Model("own", "Your board and the offer", "approx",
              state="your pattern lines, wall, floor and score, plus the tiles in the "
                    "factories and the center",
              size="about 60 numbers",
              actions="a take (source and color), then a placement (line or floor)",
              reward="the change in your own score, or +1 / -1 at the end",
              note="Enough to choose a good placement. It cannot see which colors your "
                   "rival needs, so it never takes a tile just to deny it, and it cannot "
                   "tell how likely a color is in the next refill."),
        Model("table", "All boards and the offer", "approx",
              state="every player's board and score plus the factories and the center",
              size="about 120 numbers for two players",
              actions="take, then place",
              reward="your score minus the best rival's, or +1 / -1 at the end",
              note="Markov within a round: no chance node happens until the offer is empty. "
                   "Across rounds it is not. The next refill depends on what is left in the "
                   "bag and the lid, which this state forgets."),
        Model("bag", "All boards, the offer, the bag and the lid", True,
              state="everything above plus the tile counts per color in the bag and in the "
                    "lid",
              size="about 130 numbers for two players",
              actions="take, then place",
              reward="+1 win / -1 loss",
              note="Fully Markov. The bag counts give the exact draw probabilities. A player "
                   "who counts discarded tiles plays with this model, everyone else with "
                   "the one above."),
    )

    bots = (
        Bot("randy", "Randy Rookie", "Takes and places at random. The floor fills up fast.",
            1, icon="dice"),
        Bot("gus", "Greedy Gus", "Grabs the biggest pile he can place without spilling.", 2,
            cards=("no-floor", "big-grab"), icon="cherry"),
        Bot("tina", "Tidy Tina", "Finishes lines when she can, short lines first.", 3,
            cards=("no-floor", "complete", "short-first"), icon="star"),
        Bot("mo", "Mosaic Mo", "Finishes lines for the most wall points, then counts the "
            "points of every move. Spills on purpose when it pays.", 4,
            cards=("complete", "value"), icon="gem"),
    )

    challenges = (
        Challenge("finish", "Play a game to the end", "finish"),
        Challenge("beat-tina", "Win a game against Tidy Tina", "win", 1, bot="tina"),
        Challenge("odds", "Open the odds lens while the factories fill", "lens", 1,
                  lens="odds"),
        Challenge("beat-mo", "Win a game against Mosaic Mo", "win", 2, bot="mo"),
        Challenge("stack-vs-mo", "Build a card stack that wins 50 of 100 games against "
                  "Mosaic Mo", "sim", 3, bot="mo", value=0.5),
    )

    def __init__(self, **params) -> None:
        super().__init__(**params)
        self.num_players = self.p["players"]
        self.num_factories = FACTORIES[self.num_players]

    # ------------------------------------------------------------------ rules
    def initial_state(self) -> ZaluState:
        n = self.num_players
        s = ZaluState(factories=[[0] * SIZE for _ in range(self.num_factories)],
                      line_color=[[-1] * SIZE for _ in range(n)],
                      line_count=[[0] * SIZE for _ in range(n)],
                      walls=[0] * n, floors=[[] for _ in range(n)], scores=[0] * n)
        s.to_move = CHANCE
        return s

    def is_terminal(self, s: ZaluState) -> bool:
        return s.over

    def tiebreak(self, s: ZaluState, seat: int) -> tuple[int, int]:
        return s.scores[seat], full_rows(s.walls[seat])

    def returns(self, s: ZaluState) -> list[float]:
        return self.returns_from_scores([self.tiebreak(s, i) for i in range(self.num_players)])

    def timeout_returns(self, s: ZaluState) -> list[float]:
        return self.returns(s)

    def chance_outcomes(self, s: ZaluState) -> list[tuple[Action, float]]:
        total = sum(s.bag)
        return [(COLORS[k], n / total) for k, n in enumerate(s.bag) if n]

    def sources(self, s: ZaluState) -> list[tuple[int, list[int]]]:
        """``(source, counts)`` for each factory and the center (source ``-1``)."""
        return list(enumerate(s.factories)) + [(-1, s.center)]

    def can_place(self, s: ZaluState, seat: int, line: int, color: int) -> bool:
        if has(s.walls[seat], line, wall_col(line, color)):
            return False
        if s.line_color[seat][line] not in (-1, color):
            return False
        return s.line_count[seat][line] < line + 1

    def legal_actions(self, s: ZaluState) -> list[Action]:
        if s.stage == "take":
            return [take_action(src, k) for src, counts in self.sources(s)
                    for k in range(SIZE) if counts[k]]
        color = s.held[0]
        return [line_action(r) for r in range(SIZE)
                if self.can_place(s, s.to_move, r, color)] + [FLOOR_ACTION]

    # ---- flow
    def resolve_chance(self, s: ZaluState, a: Action) -> None:
        k = COLORS.index(str(a))
        s.bag[k] -= 1
        s.factories[s.filled // PER_FACTORY][k] += 1
        s.filled += 1
        self._continue_fill(s)

    def _continue_fill(self, s: ZaluState) -> None:
        if s.filled < PER_FACTORY * self.num_factories:
            if not sum(s.bag):
                s.bag, s.lid = s.lid, [0] * SIZE      # refill the bag from the lid
            if sum(s.bag):
                return                                # draw the next tile
        self._start_offer(s)

    def _start_offer(self, s: ZaluState) -> None:
        if not any(sum(f) for f in s.factories):
            self._finish(s)                           # not a single tile left anywhere
            return
        s.stage = "take"
        s.marker_in_center = True
        s.next_starter = -1
        s.turn = s.to_move = s.starter

    def play(self, s: ZaluState, a: Action) -> None:
        seat = s.to_move
        if s.stage == "take":
            src, k = parse_take(a)
            if src < 0:
                n = s.center[k]
                s.center[k] = 0
                if s.marker_in_center:
                    s.marker_in_center = False
                    s.next_starter = seat
                    self._drop(s, seat, MARKER, 1)
            else:
                f = s.factories[src]
                n = f[k]
                f[k] = 0
                for j in range(SIZE):
                    s.center[j] += f[j]
                    f[j] = 0
            s.held = (k, n)
            s.stage = "place"
            return
        k, n = s.held
        s.held = None
        line = parse_place(a)
        if line is not None:
            put = min(n, line + 1 - s.line_count[seat][line])
            s.line_color[seat][line] = k
            s.line_count[seat][line] += put
            n -= put
        self._drop(s, seat, k, n)
        s.stage = "take"
        if any(sum(counts) for _, counts in self.sources(s)):
            s.turn = s.to_move = (seat + 1) % self.num_players
        else:
            self._tile_walls(s)

    def _drop(self, s: ZaluState, seat: int, color: int, n: int) -> None:
        """Put ``n`` tiles on the floor; what does not fit goes to the lid."""
        floor = s.floors[seat]
        for _ in range(n):
            if len(floor) < len(FLOOR):
                floor.append(color)
            elif color != MARKER:
                s.lid[color] += 1

    def _tile_walls(self, s: ZaluState) -> None:
        s.report = []
        for seat in range(self.num_players):
            gain, tiles = 0, []
            for r in range(SIZE):
                k = s.line_color[seat][r]
                if s.line_count[seat][r] < r + 1:
                    continue
                c = wall_col(r, k)
                s.walls[seat] |= bit(r, c)
                pts = tile_points(s.walls[seat], r, c)
                gain += pts
                tiles.append([r, c, pts])
                s.lid[k] += r                          # the rest of the line
                s.line_color[seat][r] = -1
                s.line_count[seat][r] = 0
            floor = s.floors[seat]
            loss = min(floor_penalty(len(floor)), s.scores[seat] + gain)
            s.scores[seat] += gain - loss
            for k in floor:
                if k != MARKER:
                    s.lid[k] += 1
            s.floors[seat] = []
            s.report.append({"gain": gain, "loss": loss, "tiles": tiles})
        if s.next_starter >= 0:
            s.starter = s.next_starter
        if any(full_rows(w) for w in s.walls):
            self._finish(s)
            return
        s.round += 1
        s.stage = "fill"
        s.filled = 0
        s.factories = [[0] * SIZE for _ in range(self.num_factories)]
        s.center = [0] * SIZE
        s.marker_in_center = False
        s.turn = s.starter
        s.to_move = CHANCE
        self._continue_fill(s)

    def _finish(self, s: ZaluState) -> None:
        s.bonus = [self.end_bonus(w) for w in s.walls]
        for seat, b in enumerate(s.bonus):
            s.scores[seat] += b
        s.over = True

    @staticmethod
    def end_bonus(wall: int) -> int:
        return (ROW_BONUS * full_rows(wall) + COL_BONUS * full_cols(wall)
                + COLOR_BONUS * full_colors(wall))

    # ------------------------------------------------------------ analysis hooks
    def key(self, s: ZaluState):
        return (tuple(s.bag), tuple(s.lid), tuple(tuple(f) for f in s.factories),
                tuple(s.center), s.marker_in_center,
                tuple(tuple(c) for c in s.line_color), tuple(tuple(c) for c in s.line_count),
                tuple(s.walls), tuple(tuple(f) for f in s.floors), tuple(s.scores),
                s.starter, s.next_starter, s.stage, s.filled, s.held, s.turn, s.to_move,
                s.over)

    def heuristic(self, s: ZaluState, player: int) -> float:
        def value(seat: int) -> float:
            v = s.scores[seat] - floor_penalty(len(s.floors[seat]))
            for r in range(SIZE):
                if s.line_count[seat][r] == r + 1:
                    v += 1.5                              # a full line scores this round
            return v + self.end_bonus(s.walls[seat]) / 2
        mine = value(player)
        rest = max(value(i) for i in range(self.num_players) if i != player)
        return self.squash(mine - rest, 20)

    # --------------------------------------------------------------- rule cards
    def plans(self, s: ZaluState, seat: int) -> list[Plan]:
        """Every take (in the take stage) combined with every legal placement."""
        if s.stage == "place":
            options = [(None, s.held[0], s.held[1], False)]
        else:
            options = []
            for src, counts in self.sources(s):
                for k in range(SIZE):
                    if counts[k]:
                        marker = src < 0 and s.marker_in_center
                        options.append((take_action(src, k), k, counts[k], marker))
        out = []
        for take, k, n, marker in options:
            for r in range(SIZE):
                if self.can_place(s, seat, r, k):
                    room = r + 1 - s.line_count[seat][r]
                    put = min(n, room)
                    c = wall_col(r, k)
                    pts = tile_points(s.walls[seat] | bit(r, c), r, c)
                    out.append(Plan(take, line_action(r), k, r, n - put + marker, put == room,
                                    pts, n, r + 1 - room + put))
            out.append(Plan(take, FLOOR_ACTION, k, None, n + marker, False, 0, n))
        return out

    def _choose(self, s: ZaluState, candidates, player: int, plans: list[Plan], rank):
        """The current-stage action of the best-ranked plan among ``candidates``."""
        stage_take = s.stage == "take"
        live = [p for p in plans if (p.take if stage_take else p.place) in candidates]
        if not live:
            return None
        best = max(live, key=rank)
        return best.take if stage_take else best.place

    def _clean_plans(self, s: ZaluState, player: int) -> list[Plan]:
        return [p for p in self.plans(s, player) if p.line is not None and p.floor == 0]

    @avoid("no-floor", "Keep the floor clean",
           "Never drop tiles on the floor when a move without floor tiles exists.", "shield")
    def card_no_floor(self, s: ZaluState, action, player):
        plans = self.plans(s, player)
        if s.stage == "take":
            mine = [p for p in plans if p.take == action]
        else:
            mine = [p for p in plans if p.place == action]
        return min(p.floor for p in mine) > 0

    @avoid("no-marker", "Leave the marker",
           "Do not be the first to take from the center. The marker costs a floor space.",
           "barrier")
    def card_no_marker(self, s: ZaluState, action, player):
        return s.stage == "take" and s.marker_in_center and str(action).startswith(CENTER + ":")

    @pick("complete", "Finish a line",
          "Fill a pattern line to the end so it reaches the wall this round. Among those, "
          "pick the one whose wall tile scores most.", "check")
    def card_complete(self, s: ZaluState, candidates, player, rng):
        plans = [p for p in self.plans(s, player) if p.completes]
        return self._choose(s, candidates, player, plans,
                            lambda p: (p.points, -p.floor, -p.line))

    @pick("big-grab", "Take the most",
          "Take the biggest pile and put it where the fewest tiles fall to the floor.", "coin")
    def card_big_grab(self, s: ZaluState, candidates, player, rng):
        return self._choose(s, candidates, player, self.plans(s, player),
                            lambda p: (p.tiles - p.floor, -p.floor, p.line is not None))

    @pick("short-first", "Short lines first",
          "Place in the shortest pattern line that holds all your tiles. Short lines fill "
          "fast and score early.", "ladder")
    def card_short_first(self, s: ZaluState, candidates, player, rng):
        return self._choose(s, candidates, player, self._clean_plans(s, player),
                            lambda p: (-p.line, p.tiles))

    @pick("plan-wall", "Build next to your tiles",
          "Place where the wall tile will touch the most tiles once the line is full.",
          "chart")
    def card_plan_wall(self, s: ZaluState, candidates, player, rng):
        return self._choose(s, candidates, player, self._clean_plans(s, player),
                            lambda p: (p.points, p.tiles, -p.line))

    @pick("value", "Count the points",
          "Score every move: wall points if the line fills (a share of them if it only "
          "grows) minus what the new floor tiles cost. Play the best.", "sigma")
    def card_value(self, s: ZaluState, candidates, player, rng):
        on_floor = len(s.floors[player])

        def worth(p: Plan) -> float:
            cost = floor_penalty(on_floor + p.floor) - floor_penalty(on_floor)
            if p.line is None:
                return -cost
            share = 1.0 if p.completes else 0.5 * p.after / (p.line + 1)
            return p.points * share - cost
        return self._choose(s, candidates, player, self.plans(s, player),
                            lambda p: (worth(p), p.completes, -(p.line or 0)))

    # ------------------------------------------------------------ presentation
    def outcome_label(self, s: ZaluState, a: Action) -> str:
        return str(a)

    def _source_name(self, src: int) -> str:
        return "the center" if src < 0 else f"factory {src + 1}"

    def move_label(self, s: ZaluState, a: Action) -> str:
        if s.stage == "take":
            src, k = parse_take(a)
            counts = s.center if src < 0 else s.factories[src]
            return f"{counts[k]} {COLORS[k]} from {self._source_name(src)}"
        line = parse_place(a)
        return "Floor" if line is None else f"Line {line + 1}"

    def describe(self, s: ZaluState, a: Action, player: int) -> str:
        if s.stage == "take":
            src, k = parse_take(a)
            counts = s.center if src < 0 else s.factories[src]
            text = f"takes {counts[k]} {COLORS[k]} from {self._source_name(src)}"
            if src < 0 and s.marker_in_center:
                text += " and the starting player marker"
            return text
        k, n = s.held
        line = parse_place(a)
        if line is None:
            return f"drops {n} {COLORS[k]} on the floor"
        room = line + 1 - s.line_count[player][line]
        text = f"places them in line {line + 1}"
        if n > room:
            text += f", {n - room} fall to the floor"
        return text

    def describe_chance(self, s: ZaluState, a: Action) -> str:
        return f"draws {a} for factory {s.filled // PER_FACTORY + 1}"

    def status(self, s: ZaluState, viewer: int | None) -> str:
        if self.is_terminal(s):
            scores = s.scores
            best = max(self.tiebreak(s, i) for i in range(self.num_players))
            if viewer is None:
                return "Game over: " + ", ".join(f"{self.seat_label(i)} {v}"
                                                 for i, v in enumerate(scores))
            tops = [i for i in range(self.num_players) if self.tiebreak(s, i) == best]
            if viewer in tops:
                word = "You win" if len(tops) == 1 else "You share the win"
            else:
                word = "You lose"
            return f"{word}: {scores[viewer]} points, best {best[0]}"
        if s.to_move == CHANCE:
            return f"Round {s.round}: the factories fill from the bag"
        who = self.seat_name(s.to_move, viewer)
        if s.stage == "take":
            if s.to_move == viewer:
                return "Take all tiles of one color from a factory or the center."
            return f"{who} is choosing tiles"
        k, n = s.held
        if s.to_move == viewer:
            return f"Place your {n} {COLORS[k]} in a pattern line, or on the floor."
        return f"{who} is placing {n} {COLORS[k]}"

    def insight(self, stats: dict) -> str | None:
        n = max(1, stats["n"])
        mine = stats["wins"][0]
        share = mine / n
        fair = 1 / self.num_players
        if share >= fair + 0.15:
            return (f"You won {mine} of {n}, well above a fair share of {fair:.0%}. Wall "
                    "points grow with every linked tile, so building next to your own "
                    "tiles beats scattering them, and a clean floor saves up to 14 points "
                    "a round.")
        if share <= fair - 0.1:
            return (f"You won {mine} of {n}, under a fair share of {fair:.0%}. Check the "
                    "floor first: a stack that grabs big piles spills them, and the floor "
                    "costs more per tile the fuller it gets.")
        return ("Close to a fair share. The factories are random, so a good stack wins more "
                "often, not every time. Try a card that reads the wall, not only the pile.")

    # ------------------------------------------------------------------ scene
    def _board(self, s: ZaluState, seat: int, viewer: int | None, *, live: set[str],
               compact: bool) -> dict:
        lines = []
        for r in range(SIZE):
            k = s.line_color[seat][r]
            a = line_action(r)
            lines.append({"size": r + 1, "n": s.line_count[seat][r],
                          "color": COLORS[k] if k >= 0 else None,
                          "action": a if a in live else None})
        wall = s.walls[seat]
        fresh = {(t[0], t[1]) for t in (s.report[seat]["tiles"] if s.report else [])}
        cells = [[{"color": COLORS[wall_color(r, c)], "filled": has(wall, r, c),
                   "fresh": (r, c) in fresh or None} for c in range(SIZE)]
                 for r in range(SIZE)]
        floor = ["marker" if k == MARKER else COLORS[k] for k in s.floors[seat]]
        report = s.report[seat] if s.report else None
        return {
            "seat": seat, "title": "Your board" if seat == viewer else self.seat_label(seat),
            "score": s.scores[seat], "lines": lines, "wall": cells, "floor": floor,
            "penalties": list(FLOOR),
            "floorAction": FLOOR_ACTION if FLOOR_ACTION in live else None,
            "active": not s.over and seat == s.turn, "compact": compact,
            "report": report, "bonus": s.bonus[seat] if s.bonus else None,
            "starter": seat == s.next_starter or (s.next_starter < 0 and seat == s.starter),
        }

    def scene(self, s: ZaluState, viewer: int | None) -> dict:
        live: set[str] = set()
        if not s.over and s.to_move >= 0 and viewer in (None, s.to_move):
            live = set(self.legal_actions(s))
        taking = s.stage == "take" and bool(live)

        def group(src: int, counts: list[int]) -> list[dict]:
            out = []
            for k in range(SIZE):
                if counts[k]:
                    a = take_action(src, k)
                    out.append({"color": COLORS[k], "n": counts[k],
                                "action": a if taking and a in live else None})
            return out

        me = viewer if viewer is not None else (s.to_move if s.to_move >= 0 else s.turn)
        boards = [self._board(s, me, viewer, live=live if me == s.to_move else set(),
                              compact=False)]
        boards += [self._board(s, seat, viewer, live=set(), compact=True)
                   for seat in range(self.num_players) if seat != me]
        held = None
        if s.held:
            held = {"color": COLORS[s.held[0]], "n": s.held[1], "seat": s.to_move}
        part = scene.custom(
            "zalu",
            factories=[group(i, f) for i, f in enumerate(s.factories)],
            center=group(-1, s.center), marker=s.marker_in_center, held=held,
            boards=boards, bag=list(s.bag), lid=list(s.lid), colors=list(COLORS),
            round=s.round, filling=s.stage == "fill" and not s.over, fresh=s.fresh,
        )

        def sub(i: int) -> str:
            rows = full_rows(s.walls[i])
            tiles = bin(s.walls[i]).count("1")
            text = f"{tiles} wall tiles, {rows} full row{'' if rows == 1 else 's'}"
            if s.bonus:
                text += f", bonus {s.bonus[i]}"
            return text

        players = self.scoreboard(s, viewer, score=lambda i: s.scores[i], sub=sub)
        return scene.scene([part], players=players, status=self.status(s, viewer))
