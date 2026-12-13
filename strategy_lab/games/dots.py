"""Dots and Boxes: draw lines, close boxes, and learn when to give boxes away.

Rules follow https://en.wikipedia.org/wiki/Dots_and_boxes: two players take
turns drawing one horizontal or vertical line between two neighboring dots.
Whoever draws the fourth side of a box scores it and moves again. When no
line is left, the player with more boxes wins (equal counts draw).

Design notes
------------
* The board has ``size x size`` boxes. Line ``e`` is an ``int``: first the
  horizontal lines row by row (``r * size + c``), then the vertical ones
  (``H + r * (size + 1) + c`` with ``H = size * (size + 1)``). The state
  keeps the drawn lines as a bit mask, so rule checks are popcounts.
* The boxes still to come depend only on the drawn lines, not on the score.
  The exact endgame search therefore memoizes "best future boxes for the
  mover minus the opponent's" per line mask (:meth:`Board.net`) and prunes
  captures: a capture that does not lead into a chain is always taken, and
  inside a chain only "take the next box" and "decline the rest" are
  compared. The tests check the pruned values against plain minimax.
* The 8 symmetries of the square fold positions for the game-tree lens
  (``canonical_key``) and group equivalent lines (``action_classes``). The
  2x2 board is small enough for the lens to solve exactly.
* The bots grow with the strategy the source describes: avoid third sides,
  open the smallest chain, double-cross at the end of a long chain, fight
  for control (make the opponent open the first long chain).
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache

from strategy_lab.core import (Bot, Challenge, Game, Model, Param, Policy, RulePolicy, Rulebook,
                               Trivia, avoid, pick, scene)
from strategy_lab.core.game import Action

#: Edge owners besides the seats: a free line, a line drawn by the board variant.
FREE, START = -1, -2
STARTS = ("american", "swedish", "icelandic")
COLS = "abcdef"
#: The control card solves the safe-line game only up to this many safe lines.
CONTROL_LIMIT = 10
#: The top bot searches exactly once at most this many lines are left (or no safe
#: line is left) ...
EXACT_LIMIT = 18
#: ... and gives up (falls back on its cards) after this many positions.
EXACT_BUDGET = 150_000
MEMO_CAP = 200_000


class OutOfBudget(RuntimeError):
    """The exact search needed more positions than it may visit."""


def permute(mask: int, perm: tuple[int, ...]) -> int:
    """Move bit ``e`` of ``mask`` to bit ``perm[e]``."""
    out, e = 0, 0
    while mask:
        if mask & 1:
            out |= 1 << perm[e]
        mask >>= 1
        e += 1
    return out


class Board:
    """Geometry and line-mask helpers of a ``n x n`` box board (shared by all games)."""

    def __init__(self, n: int):
        self.n = n
        self.H = H = n * (n + 1)
        self.E = 2 * H
        self.B = n * n
        self.full = (1 << self.E) - 1
        sides = []
        for r in range(n):
            for c in range(n):
                sides.append((r * n + c, (r + 1) * n + c, H + r * (n + 1) + c,
                              H + r * (n + 1) + c + 1))
        self.box_edges = tuple(sides)
        self.box_mask = tuple(sum(1 << e for e in be) for be in sides)
        touch: list[list[int]] = [[] for _ in range(self.E)]
        for b, be in enumerate(sides):
            for e in be:
                touch[e].append(b)
        self.edge_boxes = tuple(tuple(t) for t in touch)
        # symmetries: map each line's midpoint on a doubled grid (dots at even points)
        mid = {}
        for e in range(self.E):
            if e < H:
                r, c = divmod(e, n)
                mid[e] = (2 * c + 1, 2 * r)
            else:
                r, c = divmod(e - H, n + 1)
                mid[e] = (2 * c, 2 * r + 1)
        at = {xy: e for e, xy in mid.items()}
        m = 2 * n
        maps = (lambda x, y: (x, y), lambda x, y: (m - y, x), lambda x, y: (m - x, m - y),
                lambda x, y: (y, m - x), lambda x, y: (m - x, y), lambda x, y: (x, m - y),
                lambda x, y: (y, x), lambda x, y: (m - y, m - x))
        self.syms = tuple(tuple(at[f(*mid[e])] for e in range(self.E)) for f in maps)
        self.border = tuple(e for e in range(self.E) if len(self.edge_boxes[e]) == 1)
        self.left = tuple(H + r * (n + 1) for r in range(n))
        self.bottom = tuple(n * n + c for c in range(n))
        self.memo: dict[int, int] = {}
        self.safe_memo: dict[int, bool] = {}

    # ------------------------------------------------------------ line facts
    def sides(self, mask: int, b: int) -> int:
        return (mask & self.box_mask[b]).bit_count()

    def free(self, mask: int) -> list[int]:
        return [e for e in range(self.E) if not mask >> e & 1]

    def gain(self, mask: int, e: int) -> int:
        """Boxes that drawing ``e`` completes."""
        m = mask | 1 << e
        return sum(1 for b in self.edge_boxes[e] if m & self.box_mask[b] == self.box_mask[b])

    def third(self, mask: int, e: int) -> bool:
        """Does ``e`` give some box its third side without completing one?"""
        if self.gain(mask, e):
            return False
        return any(self.sides(mask, b) == 2 for b in self.edge_boxes[e])

    def safe(self, mask: int, e: int) -> bool:
        """A quiet line: every box next to it keeps at most two sides."""
        return all(self.sides(mask, b) <= 1 for b in self.edge_boxes[e])

    def safe_edges(self, mask: int) -> list[int]:
        return [e for e in self.free(mask) if self.safe(mask, e)]

    def open_three(self, mask: int) -> list[int]:
        """Boxes with exactly three sides: the mover can take them."""
        return [b for b in range(self.B) if (mask & self.box_mask[b]).bit_count() == 3]

    def last_side(self, mask: int, b: int) -> int:
        return (self.box_mask[b] & ~mask).bit_length() - 1

    def captures(self, mask: int) -> list[int]:
        return sorted({self.last_side(mask, b) for b in self.open_three(mask)})

    def neighbor(self, b: int, e: int) -> int | None:
        """The box on the other side of line ``e`` from box ``b`` (None: the border)."""
        for x in self.edge_boxes[e]:
            if x != b:
                return x
        return None

    def run(self, mask: int) -> tuple[int, int]:
        """Take every box in reach, one after another: ``(boxes taken, mask after)``."""
        taken = 0
        while True:
            caps = self.open_three(mask)
            if not caps:
                return taken, mask
            e = self.last_side(mask, caps[0])
            taken += self.gain(mask, e)
            mask |= 1 << e

    def hands_over(self, mask: int, e: int) -> int:
        """Boxes the opponent can take in a row after you draw ``e``."""
        return self.run(mask | 1 << e)[0]

    # --------------------------------------------------------- double-dealing
    def double_deal(self, mask: int) -> int | None:
        """The line that declines the last two boxes of a chain (four of a loop).

        Only offered when it pays: after taking everything instead, no safe
        line would be left and the next chain to open would hand over more
        boxes than declining costs.
        """
        caps = self.open_three(mask)
        if not caps:
            return None
        k, after = self.run(mask)
        if k not in (2, 4):
            return None
        for b in caps:
            e = self.last_side(mask, b)
            nb = self.neighbor(b, e)
            if nb is None or self.sides(mask, nb) != 2:
                continue
            f = (self.box_mask[nb] & ~mask & ~(1 << e)).bit_length() - 1
            x = self.neighbor(nb, f)
            if k == 2:
                if x is not None and self.sides(mask, x) >= 2:
                    continue                      # the chain goes on behind nb
            else:
                if x is None or self.sides(mask, x) != 2:
                    continue
                g = (self.box_mask[x] & ~mask & ~(1 << f)).bit_length() - 1
                y = self.neighbor(x, g)
                if y is None or self.sides(mask, y) != 3:
                    continue                      # not the last four of one loop
            rest = self.free(after)
            if not rest or self.safe_edges(after):
                return None
            longest = max(self.hands_over(after, r) for r in rest)
            return f if longest > k else None
        return None

    # -------------------------------------------------------------- control
    def control(self, mask: int) -> bool:
        """Does the mover make the last safe line if both play only safe lines?"""
        memo = self.safe_memo
        v = memo.get(mask)
        if v is None:
            v = any(not self.control(mask | 1 << e) for e in self.safe_edges(mask))
            memo[mask] = v
        return v

    # ----------------------------------------------------------- exact search
    def search_moves(self, mask: int) -> list[int]:
        """Moves worth searching: all free lines, or at most two when a box can be taken."""
        caps = self.open_three(mask)
        if not caps:
            return self.free(mask)
        chain = None
        for b in caps:
            e = self.last_side(mask, b)
            nb = self.neighbor(b, e)
            if nb is None or self.sides(mask, nb) != 2:
                return [e]                        # a free box: taking it is never wrong
            if chain is None:
                chain = (e, nb)
        e, nb = chain
        f = (self.box_mask[nb] & ~mask & ~(1 << e)).bit_length() - 1
        return [e, f]                             # take, or decline the rest

    def net(self, mask: int, budget: list[int]) -> int:
        """Best (mover's future boxes - opponent's future boxes) from ``mask``."""
        memo = self.memo
        v = memo.get(mask)
        if v is not None:
            return v
        if mask == self.full:
            return 0
        budget[0] -= 1
        if budget[0] < 0:
            raise OutOfBudget
        best = -self.B - 1
        for e in self.search_moves(mask):
            g = self.gain(mask, e)
            child = mask | 1 << e
            v = g + self.net(child, budget) if g else -self.net(child, budget)
            if v > best:
                best = v
        memo[mask] = best
        return best

    def move_values(self, mask: int, budget: int = EXACT_BUDGET) -> list[tuple[int, int]]:
        """Exact net future boxes of every free line for the mover."""
        if len(self.memo) > MEMO_CAP:
            self.memo.clear()
        left = [budget]
        out = []
        for e in self.free(mask):
            g = self.gain(mask, e)
            child = mask | 1 << e
            out.append((e, g + self.net(child, left) if g else -self.net(child, left)))
        return out


@lru_cache(maxsize=None)
def board(n: int) -> Board:
    return Board(n)


@dataclass
class DotsState:
    """Drawn lines (mask and owner per line), box owners, scores, the mover, the last line."""

    mask: int
    edges: list[int]
    boxes: list[int]
    scores: list[int]
    to_move: int = 0
    last: int | None = None


class ChainPolicy(Policy):
    """Exact endgame search once few lines are left; chain-aware cards before that."""

    def __init__(self, game: "DotsAndBoxes", name: str = "chains"):
        self.name = name
        self.cards = RulePolicy([game.card(c) for c in
                                 ("double-deal", "take", "control", "no-third", "short-chain")],
                                name=name)

    def values(self, game: "DotsAndBoxes", s: DotsState) -> list[tuple[int, int]] | None:
        bd = game.board
        if bd.E - s.mask.bit_count() > EXACT_LIMIT and bd.safe_edges(s.mask):
            return None                           # too early: no exact search yet
        try:
            return bd.move_values(s.mask)
        except OutOfBudget:
            return None

    def act(self, game, s, player, rng):
        vals = self.values(game, s)
        if vals is None:
            return self.cards.act(game, s, player, rng)
        best = max(v for _, v in vals)
        return rng.choice([a for a, v in vals if v == best])

    def trace(self, game, s, player):
        vals = self.values(game, s)
        if vals is None:
            return self.cards.trace(game, s, player)
        return {"reason": "search", "values": {str(a): v for a, v in vals}}


class DotsAndBoxes(Game):
    id = "dots"
    name = "Dots and Boxes"
    icon = "grid3"
    tagline = "Draw lines, close boxes, and learn when to give a few away."
    chapter = "trees"
    order = 35
    concepts = ("game-tree", "minimax", "symmetry", "heuristic", "winning-position")
    seat_names = ("Player 1", "Player 2")
    max_steps = 200

    params = {
        "size": Param(3, "Boxes per side", "3 gives a 3x3 board of boxes (4x4 dots). 2x2 is "
                                           "small enough for the exact solver of the "
                                           "game-tree lens.", min=2, max=5),
        "start": Param("american", "Start", "american: a blank board. swedish: the outer "
                                            "lines start drawn. icelandic: the left and "
                                            "bottom lines start drawn.", choices=STARTS),
    }

    rulebook = Rulebook(
        summary="Two players take turns drawing lines between neighboring dots. Close a box "
                "and it is yours. The most boxes win.",
        steps=(
            ("The board", "A square grid of dots, 3x3 boxes by default. No lines yet."),
            ("A move", "Draw one horizontal or vertical line between two neighboring dots."),
            ("Close a box", "Draw the fourth side of a box: it scores for you and you draw "
                            "again."),
            ("The end", "When every line is drawn, the player with more boxes wins. Equal "
                        "counts are a draw."),
        ),
        extra=(
            ("Chains", "Late in the game every line gives boxes away. Boxes that fall one "
                       "after another form a chain. Give away the shortest chain first."),
            ("Double-cross", "Taking a long chain, leave the last two boxes: your opponent "
                             "takes them and must open the next chain."),
            ("Control", "The player who first opens a long chain usually loses."),
            ("Swedish and Icelandic boards", "On a Swedish board the outer lines start "
                                             "drawn. On an Icelandic board only the left "
                                             "and bottom lines do."),
        ),
        source="https://en.wikipedia.org/wiki/Dots_and_boxes",
    )

    trivia = Trivia(
        names=(
            ("La Pipopipette", "French, the name Lucas gave it"),
            ("K\N{LATIN SMALL LETTER A WITH DIAERESIS}sek"
             "\N{LATIN SMALL LETTER A WITH DIAERESIS}stchen", "German"),
            ("Dots and dashes", "English"),
            ("Pigs in a pen", "English"),
            ("Timbiriche", "Spanish"),
            ("Kamertje verhuren", "Dutch"),
        ),
        variants=(
            ("Swedish board", "The outer lines start drawn. A blank start is an American "
                              "board."),
            ("Icelandic board", "Only the left and bottom lines start drawn."),
            ("Strings and Coins", "The dual game: cut strings between coins and pocket a "
                                  "coin when its last string is cut."),
            ("Other grids", "It works on triangular and hexagonal grids too."),
        ),
        facts=(
            ("Lucas", "The French mathematician \N{LATIN CAPITAL LETTER E WITH ACUTE}douard "
                      "Lucas first published it in the 19th century and called it la "
                      "pipopipette."),
            ("Hard to play perfectly", "Playing Dots and Boxes optimally is "
                                       "PSPACE-complete."),
            ("Board sizes", "A 2x2 board suits learners. A 5x5 board is good for experts."),
        ),
        source="https://en.wikipedia.org/wiki/Dots_and_boxes",
    )

    models = (
        Model("lines", "Lines, turn and score", True,
              state="which lines are drawn, whose turn it is and the box score",
              size="2^24 = 16.8 million sets of lines on the 3x3 board (24 lines), times "
                   "the scores",
              actions="draw one free line: 24 at the start",
              transition="close a box and you move again, otherwise the opponent replies "
                         "(part of the environment from your seat)",
              reward="+1 win / 0 draw / -1 loss at the end; gamma = 1",
              note="Complete and Markov. The extra turn after a box makes the order of "
                   "moves irregular: one player may move five times in a row."),
        Model("future", "Lines only (boxes still to come)", True,
              state="the drawn lines, nothing else",
              size="4,096 line sets on 2x2, 16.8 million on 3x3; folding the 8 symmetries "
                   "of the square saves almost 8 times",
              actions="draw one free line",
              transition="same as above",
              reward="boxes you close minus boxes the opponent closes from here on",
              note="The boxes still to come do not depend on the score so far. The exact "
                   "endgame search stores one number per line set and adds the score at "
                   "the end."),
        Model("chains", "Chains and safe lines", False,
              state="how many safe lines are left and how long the chains are",
              size="a few hundred feature values",
              actions="draw one free line",
              transition="not decided by the features: different boards share them",
              reward="+1 win / 0 draw / -1 loss at the end; gamma = 1",
              note="How experts think: who runs out of safe lines first, and are the "
                   "chains long? A good guide, but not Markov."),
    )

    bots = (
        Bot("randy", "Randy Rookie", "Draws random lines.", 1, icon="dice"),
        Bot("greta", "Greedy Greta", "Takes every box she can and never draws a third "
            "side. Then she gives away whatever comes first.", 2,
            cards=("take", "no-third"), icon="hand"),
        Bot("chuck", "Chain Chuck", "Gives away the shortest chain and double-crosses at the "
            "end of a long one.", 3,
            cards=("double-deal", "take", "no-third", "short-chain"), icon="layers"),
        Bot("cora", "Control Cora", "Fights for control, then searches the endgame "
            "exactly.", 4, policy="policy_chains", icon="brain"),
    )

    challenges = (
        Challenge("finish", "Play a game to the end", "finish"),
        Challenge("beat-greta", "Beat Greedy Greta", "win", 1, bot="greta"),
        Challenge("tree", "Open the game-tree lens", "lens", 1, lens="tree"),
        Challenge("beat-chuck", "Beat Chain Chuck", "win", 2, bot="chuck"),
        Challenge("beat-cora", "Beat Control Cora", "win", 3, bot="cora"),
        Challenge("stack-greta", "Build a card stack that beats Greedy Greta in 70% of 100 "
                  "games", "sim", 3, bot="greta", metric="winrate", value=0.7),
    )

    def __init__(self, **params) -> None:
        super().__init__(**params)
        self.n = int(self.p["size"])
        self.board = board(self.n)
        start = self.p["start"]
        bd = self.board
        self.pre = (bd.border if start == "swedish"
                    else bd.left + bd.bottom if start == "icelandic" else ())

    # ------------------------------------------------------------------ rules
    def initial_state(self) -> DotsState:
        bd = self.board
        edges = [FREE] * bd.E
        mask = 0
        for e in self.pre:
            edges[e] = START
            mask |= 1 << e
        return DotsState(mask, edges, [FREE] * bd.B, [0, 0])

    def copy_state(self, s: DotsState) -> DotsState:
        return DotsState(s.mask, s.edges[:], s.boxes[:], s.scores[:], s.to_move, s.last)

    def current_player(self, s: DotsState) -> int:
        return s.to_move

    def legal_actions(self, s: DotsState) -> list[Action]:
        return self.board.free(s.mask)

    def move(self, s: DotsState, a: Action) -> None:
        e = int(a)
        bd = self.board
        s.mask |= 1 << e
        s.edges[e] = s.to_move
        s.last = e
        closed = False
        for b in bd.edge_boxes[e]:
            if s.mask & bd.box_mask[b] == bd.box_mask[b]:
                s.boxes[b] = s.to_move
                s.scores[s.to_move] += 1
                closed = True
        if not closed:
            s.to_move = 1 - s.to_move

    def is_terminal(self, s: DotsState) -> bool:
        return s.mask == self.board.full

    def winner(self, s: DotsState) -> int | None:
        a, b = s.scores
        return None if a == b else (0 if a > b else 1)

    def heuristic(self, s: DotsState, player: int) -> float:
        """Box lead plus the boxes the mover can take now, scaled to (-1, 1)."""
        bd = self.board
        lead = s.scores[player] - s.scores[1 - player]
        ready = len(bd.open_three(s.mask))
        lead += ready if s.to_move == player else -ready
        return max(-0.95, min(0.95, lead / bd.B))

    # --------------------------------------------------------------- symmetry
    def key(self, s: DotsState) -> str:
        return f"{s.mask:x}|{s.to_move}|{s.scores[0]}:{s.scores[1]}"

    def canonical_key(self, s: DotsState) -> str:
        """Rotations and reflections of the square; only the score gap matters."""
        low = min(permute(s.mask, p) for p in self.board.syms)
        return f"{low:x}|{s.to_move}|{s.scores[0] - s.scores[1]}"

    def action_classes(self, s: DotsState, actions: list[Action]) -> list[list[Action]]:
        """Lines that a symmetry of the current drawing maps onto each other."""
        stab = [p for p in self.board.syms if permute(s.mask, p) == s.mask]
        classes: dict[int, list[Action]] = {}
        for a in actions:
            classes.setdefault(min(p[a] for p in stab), []).append(a)
        return list(classes.values())

    # ------------------------------------------------------------- rule cards
    @pick("take", "Take a free box", "If a box has three sides, draw the fourth and take it.",
          "hand")
    def card_take(self, s, candidates, player, rng):
        caps = [e for e in self.board.captures(s.mask) if e in candidates]
        return rng.choice(caps) if caps else None

    @avoid("no-third", "Never draw a third side",
           "A box with three sides is a gift: your opponent takes it and moves again.",
           "barrier")
    def card_no_third(self, s, a, player):
        return self.board.third(s.mask, a)

    @pick("short-chain", "Give the shortest chain",
          "When every line gives boxes away, open the chain that hands over the fewest. "
          "Open a pair in the middle, so it cannot be declined.", "scissors")
    def card_short_chain(self, s, candidates, player, rng):
        bd = self.board
        if any(bd.gain(s.mask, e) or bd.safe(s.mask, e) for e in candidates):
            return None
        scored = []
        for e in candidates:
            after = s.mask | 1 << e
            threes = sum(1 for b in bd.edge_boxes[e] if bd.sides(after, b) == 3)
            scored.append((bd.hands_over(s.mask, e), -threes, e))
        low = min(x[:2] for x in scored)
        return rng.choice([e for loss, t, e in scored if (loss, t) == low])

    @pick("double-deal", "Double-deal",
          "Taking a chain while long chains still wait, leave the last two boxes (four in a "
          "loop). Your opponent takes them and must open the next chain.", "handshake")
    def card_double_deal(self, s, candidates, player, rng):
        f = self.board.double_deal(s.mask)
        return f if f is not None and f in candidates else None

    @pick("control", "Make them open first",
          "While safe lines are left, look ahead through them only and draw one that leaves "
          "your opponent the last safe move short: they must open the first chain.",
          "compass")
    def card_control(self, s, candidates, player, rng):
        bd = self.board
        if any(bd.gain(s.mask, e) for e in candidates):
            return None
        safe = [e for e in candidates if bd.safe(s.mask, e)]
        if not safe or len(bd.safe_edges(s.mask)) > CONTROL_LIMIT:
            return None
        if len(bd.safe_memo) > MEMO_CAP:
            bd.safe_memo.clear()
        wins = [e for e in safe if not bd.control(s.mask | 1 << e)]
        return rng.choice(wins) if wins else None

    def policy_chains(self) -> Policy:
        return ChainPolicy(self, name="Control Cora")

    # ----------------------------------------------------------- presentation
    def edge_name(self, e: int) -> str:
        n, H = self.n, self.board.H
        if e < H:
            r, c = divmod(e, n)
            return f"{COLS[c]}{r + 1}-{COLS[c + 1]}{r + 1}"
        r, c = divmod(e - H, n + 1)
        return f"{COLS[c]}{r + 1}-{COLS[c]}{r + 2}"

    def action_label(self, s, a) -> str:
        return self.edge_name(int(a))

    def describe(self, s, a, player) -> str:
        g = self.board.gain(s.mask, int(a))
        boxes = f" and closes {g} box{'es' if g > 1 else ''}" if g else ""
        return f"draws {self.edge_name(int(a))}{boxes}"

    def status(self, s: DotsState, viewer: int | None) -> str:
        if not self.is_terminal(s):
            return ""
        w = self.winner(s)
        score = f"{s.scores[0]}-{s.scores[1]}"
        if w is None:
            return f"Draw {score}"
        if viewer is None:
            return f"{self.seat_label(w)} wins {score}"
        return f"{'You win' if w == viewer else 'You lose'} {score}"

    def scene(self, s: DotsState, viewer: int | None) -> dict:
        live = not self.is_terminal(s)
        part = scene.custom("dots", n=self.n, edges=list(s.edges), boxes=list(s.boxes),
                            last=s.last, live=live)
        players = [scene.player("You" if seat == viewer else self.seat_label(seat),
                                score=s.scores[seat],
                                sub="box" if s.scores[seat] == 1 else "boxes",
                                active=live and s.to_move == seat, owner=seat)
                   for seat in range(2)]
        return scene.scene([part], players=players, status=self.status(s, viewer))
