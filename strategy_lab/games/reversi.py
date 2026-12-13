"""Reversi: trap a line of discs and flip it. The corners never flip back.

The modern rules (the Othello start): four discs in the middle, dark moves
first, a move must flip at least one disc, a player without a move passes,
and the game ends when neither player can move. Most discs wins.

Design notes
------------
* The board is two **bitboards**, one Python int per seat (bit ``r * n + c``).
  Move generation shifts whole boards in the eight directions, so finding
  every legal move costs a few dozen integer operations. This is what makes
  an alpha-beta bot affordable in pure Python (and in Pyodide).
* ``move`` caches the legal moves of the next player in the state, so
  ``legal_actions`` and ``is_terminal`` are free. ``"pass"`` is the only
  legal action of a player without a move.
* ``legal_actions`` lists corners first and the squares next to corners
  last. The order means nothing to the rules but lets alpha-beta prune more.
* The 8 symmetries of the square board map the start position onto itself:
  ``canonical_key`` folds them and ``action_classes`` groups the four
  opening moves into one decision.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from functools import lru_cache

from strategy_lab.core import (
    Bot, Challenge, Game, Model, Param, Rulebook, Trivia, WindowSearch, avoid, pick, scene,
)
from strategy_lab.core.game import Action
from strategy_lab.families.board import _transforms

PASS = "pass"
#: Small dot on the squares the player to move may play.
HINT = "\N{MIDDLE DOT}"
FILES = "abcdefgh"

#: Static square values: corner, X-square, C-square, other edge, second ring.
W_CORNER, W_X, W_C, W_EDGE, W_RING = 25, -12, -6, 4, -1


@dataclass(slots=True)
class ReversiState:
    """Both bitboards, whose turn it is, and what the last move did.

    ``moves`` caches the legal-move bitboard of the player to move (0 means
    they must pass, or the game is ``over``). ``last`` is the cell of the
    last disc placed (``None`` after a pass or at the start), ``flipped``
    the bitboard of the discs it turned.
    """

    discs: list[int]
    to_move: int = 0
    moves: int = 0
    last: int | None = None
    flipped: int = 0
    over: bool = False


@dataclass(frozen=True)
class Geometry:
    """Precomputed masks of an ``n x n`` board."""

    n: int
    full: int
    #: (shift, mask): positive shifts go left (towards higher bits).
    dirs: tuple[tuple[int, int], ...]
    corners: int
    #: Per corner: (corner bit, X-square bit, C-squares mask).
    near: tuple[tuple[int, int, int], ...]
    #: Edge squares that are neither corners nor C-squares.
    edges: int
    #: Second-ring squares that are not X-squares.
    ring: int
    #: Static value of each cell (move ordering, cards).
    weight: tuple[int, ...]
    #: Cells sorted by static value, best first.
    order: tuple[int, ...]


@lru_cache(maxsize=None)
def geometry(n: int) -> Geometry:
    full = (1 << n * n) - 1
    col0 = sum(1 << (r * n) for r in range(n))
    coln = col0 << (n - 1)
    not0, notn = full & ~col0, full & ~coln
    dirs = ((1, not0), (-1, notn), (n, full), (-n, full),
            (n + 1, not0), (n - 1, notn), (-(n - 1), not0), (-(n + 1), notn))

    def bit(r, c):
        return 1 << (r * n + c)

    last = n - 1
    near = []
    for r, c, dr, dc in ((0, 0, 1, 1), (0, last, 1, -1), (last, 0, -1, 1), (last, last, -1, -1)):
        near.append((bit(r, c), bit(r + dr, c + dc), bit(r + dr, c) | bit(r, c + dc)))
    corners = sum(cb for cb, _, _ in near)
    xs = sum(xb for _, xb, _ in near)
    cs = sum(cm for _, _, cm in near)
    edge_all = sum(bit(r, c) for r in range(n) for c in range(n)
                   if r in (0, last) or c in (0, last))
    ring_all = sum(bit(r, c) for r in range(1, last) for c in range(1, last)
                   if r in (1, last - 1) or c in (1, last - 1))
    edges = edge_all & ~corners & ~cs
    ring = ring_all & ~xs
    weight = []
    for i in range(n * n):
        b = 1 << i
        weight.append(W_CORNER if b & corners else W_X if b & xs else W_C if b & cs
                      else W_EDGE if b & edges else W_RING if b & ring else 0)
    order = tuple(sorted(range(n * n), key=lambda i: (-weight[i], i)))
    return Geometry(n, full, dirs, corners, tuple(near), edges, ring, tuple(weight), order)


def legal_bits(geo: Geometry, me: int, them: int) -> int:
    """Bitboard of the empty squares where ``me`` flips at least one disc."""
    empty = ~(me | them) & geo.full
    legal = 0
    extra = geo.n - 3                   # a run of opponent discs is at most n - 2 long
    for s, m in geo.dirs:
        om = them & m
        if s > 0:
            t = (me << s) & om
            for _ in range(extra):
                t |= (t << s) & om
            legal |= (t << s) & m & empty
        else:
            s = -s
            t = (me >> s) & om
            for _ in range(extra):
                t |= (t >> s) & om
            legal |= (t >> s) & m & empty
    return legal


def flip_bits(geo: Geometry, me: int, them: int, cell: int) -> int:
    """Bitboard of the discs a disc on ``cell`` turns over."""
    flips = 0
    b = 1 << cell
    for s, m in geo.dirs:
        run = 0
        x = ((b << s) if s > 0 else (b >> -s)) & m
        while x & them:
            run |= x
            x = ((x << s) if s > 0 else (x >> -s)) & m
        if x & me:
            flips |= run
    return flips


class Reversi(Game):
    id = "reversi"
    name = "Reversi"
    icon = "discs"
    tagline = "Trap a line, flip it to your color. Corners never flip back."
    chapter = "trees"
    order = 25
    concepts = ("minimax", "heuristic", "game-tree", "branching-factor", "symmetry")
    seat_names = ("Blue", "Red")
    max_steps = 200

    params = {
        "size": Param(8, "Board size", "8 x 8 is the standard board, 6 x 6 a quick game.",
                      choices=(8, 6)),
    }

    rulebook = Rulebook(
        summary="Two players place discs on a square board. A disc that traps a straight "
                "line of the opponent's discs flips that line to its own color. Most discs "
                "at the end wins.",
        steps=(
            ("The start", "Four discs sit in the middle, two of each color on a diagonal. "
                          "Blue plays the dark side and moves first."),
            ("A move", "Place a disc on an empty square so that one or more lines of "
                       "opponent discs lie between it and another disc of yours. Rows, "
                       "columns and diagonals all count."),
            ("Flip", "Every trapped line flips to your color. A move must flip at least "
                     "one disc."),
            ("Pass", "No legal move? You pass and the opponent moves again. The game ends "
                     "when neither player can move."),
            ("Winning", "Most discs of your color wins. Empty squares left at the end count "
                        "for the winner."),
        ),
        extra=(
            ("Board size", "Play on the standard 8 x 8 board or a quick 6 x 6 board."),
            ("Perfect play", "On 4 x 4 and 6 x 6 boards the second player wins with perfect "
                             "play. On 8 x 8, perfect play ends in a draw."),
        ),
        source="https://en.wikipedia.org/wiki/Reversi",
    )

    trivia = Trivia(
        names=(
            ("Reversi", "the original English name, 1883"),
            ("Othello", "the version with a fixed four-disc start, patented in Japan in 1971"),
            ("Osero", "how Othello is written in Japanese"),
        ),
        variants=(
            ("Original reversi", "Starts with an empty board. The first two moves of each "
                                 "player fill the four center squares without flipping."),
            ("Othello", "Starts with four discs on the center squares. This is the version "
                        "played here."),
        ),
        facts=(
            ("Two inventors", "Lewis Waterman and John W. Mollett both claimed to have "
                              "invented reversi in 1883, each calling the other a fraud."),
            ("Ravensburger", "In 1893 the German publisher Ravensburger made reversi one of "
                             "its first games."),
            ("Machines", "In 1997 the program Logistello beat the human champion Takeshi "
                         "Murakami six games to zero."),
        ),
        source="https://en.wikipedia.org/wiki/Reversi",
    )

    models = (
        Model("board", "Raw board", True,
              state="every square as empty, blue or red, plus whose turn it is",
              size="at most 3^64 (about 3 x 10^30) boards on 8 x 8, far fewer reachable",
              actions="the empty squares that flip something, or pass: about 10 moves",
              transition="your disc flips its lines, then the opponent replies: from your "
                         "seat the opponent is part of the environment",
              reward="+1 win / 0 draw / -1 loss at the end; gamma = 1",
              note="Complete and Markov. A disc count alone would not be: one disc can "
                   "flip a whole row on the next move."),
        Model("folded", "Symmetry-folded board", True,
              state="the board up to rotation and reflection (8 symmetries)",
              size="almost 8 times fewer positions",
              actions="one move per class of symmetric moves: the four opening moves are "
                      "one decision",
              transition="same as above",
              reward="+1 win / 0 draw / -1 loss at the end; gamma = 1",
              note="No gravity, so all 8 symmetries of the square survive, unlike the "
                   "single mirror of Connect Four."),
        Model("features", "Corners, edges and mobility", False,
              state="a few counts: corners, edges and legal moves of each side, and the "
                    "number of empty squares",
              size="a few thousand feature values",
              actions="the legal squares",
              transition="not decided by the features: two boards with the same counts can "
                         "have very different futures",
              reward="+1 win / 0 draw / -1 loss at the end; gamma = 1",
              note="Not Markov, but a good guess of who is ahead. The search bot scores "
                   "positions with these features at its horizon."),
    )

    bots = (
        Bot("randy", "Randy Rookie", "Places a disc on a random legal square.", 1,
            icon="dice"),
        Bot("greta", "Greedy Greta", "Takes a corner when she can, else flips as many "
            "discs as possible.", 2, cards=("corner", "greedy"), icon="pig"),
        Bot("cora", "Corner Cora", "Takes corners, stays off squares that give one away, "
            "and leaves you as few moves as possible.", 3,
            cards=("corner", "no-x", "mobility"), icon="shield"),
        Bot("otto", "Oracle Otto", "Looks four plies ahead (six on the small board) and "
            "scores the board by corners, edges and mobility.", 4, policy="policy_search",
            icon="brain"),
    )

    challenges = (
        Challenge("finish", "Play a game to the end", "finish"),
        Challenge("beat-greta", "Beat Greedy Greta", "win", 1, bot="greta"),
        Challenge("tree", "Open the game-tree lens", "lens", 1, lens="tree"),
        Challenge("beat-cora", "Beat Corner Cora", "win", 2, bot="cora"),
        Challenge("stack-greta", "Build a card stack that beats Greedy Greta in 70% of 100 "
                  "games", "sim", 3, bot="greta", metric="winrate", value=0.7),
    )

    def __init__(self, **params) -> None:
        super().__init__(**params)
        self.n = int(self.p["size"])
        self.geo = geometry(self.n)

    # ------------------------------------------------------------------ rules
    def initial_state(self) -> ReversiState:
        n, m = self.n, self.n // 2
        dark = (1 << ((m - 1) * n + m - 1)) | (1 << (m * n + m))
        light = (1 << ((m - 1) * n + m)) | (1 << (m * n + m - 1))
        s = ReversiState([dark, light])
        s.moves = legal_bits(self.geo, dark, light)
        return s

    def position(self, rows: list[str], to_move: int = 0) -> ReversiState:
        """A state from text rows, top row first: ``X`` blue, ``O`` red, ``.`` empty."""
        discs = [0, 0]
        for r, row in enumerate(rows):
            for c, ch in enumerate(row):
                if ch in "XO":
                    discs["XO".index(ch)] |= 1 << (r * self.n + c)
        s = ReversiState(discs, to_move)
        s.moves = legal_bits(self.geo, discs[to_move], discs[1 - to_move])
        s.over = not s.moves and not legal_bits(self.geo, discs[1 - to_move], discs[to_move])
        return s

    def copy_state(self, s: ReversiState) -> ReversiState:
        return ReversiState(s.discs[:], s.to_move, s.moves, s.last, s.flipped, s.over)

    def current_player(self, s: ReversiState) -> int:
        return s.to_move

    def legal_actions(self, s: ReversiState) -> list[Action]:
        if s.over:
            return []
        if not s.moves:
            return [PASS]
        m = s.moves
        return [i for i in self.geo.order if m >> i & 1]

    def move(self, s: ReversiState, a: Action) -> None:
        me = s.to_move
        if a == PASS:
            s.last, s.flipped = None, 0
        else:
            cell = int(a)
            mine, theirs = s.discs[me], s.discs[1 - me]
            flips = flip_bits(self.geo, mine, theirs, cell)
            s.discs[me] = mine | (1 << cell) | flips
            s.discs[1 - me] = theirs & ~flips
            s.last, s.flipped = cell, flips
        nxt = 1 - me
        s.to_move = nxt
        s.moves = legal_bits(self.geo, s.discs[nxt], s.discs[me])
        if not s.moves and not legal_bits(self.geo, s.discs[me], s.discs[nxt]):
            s.over = True

    def is_terminal(self, s: ReversiState) -> bool:
        return s.over

    def counts(self, s: ReversiState) -> tuple[int, int]:
        return s.discs[0].bit_count(), s.discs[1].bit_count()

    def winner(self, s: ReversiState) -> int | None:
        a, b = self.counts(s)
        return None if a == b else (0 if a > b else 1)

    def scores(self, s: ReversiState) -> list[int]:
        """Disc counts; at the end the empty squares count for the winner."""
        counts = list(self.counts(s))
        w = self.winner(s) if s.over else None
        if w is not None:
            counts[w] += self.n * self.n - sum(counts)
        return counts

    # ---------------------------------------------------------------- helpers
    def flips(self, s: ReversiState, cell: int, player: int) -> int:
        """Bitboard of the discs ``player`` turns by playing ``cell``."""
        return flip_bits(self.geo, s.discs[player], s.discs[1 - player], cell)

    def replies(self, s: ReversiState, cell: int, player: int) -> int:
        """How many legal moves the opponent has after ``player`` plays ``cell``."""
        f = self.flips(s, cell, player)
        mine = s.discs[player] | (1 << cell) | f
        theirs = s.discs[1 - player] & ~f
        return legal_bits(self.geo, theirs, mine).bit_count()

    def is_corner(self, cell: int) -> bool:
        return bool(self.geo.corners >> cell & 1)

    def is_edge(self, cell: int) -> bool:
        r, c = divmod(cell, self.n)
        return r in (0, self.n - 1) or c in (0, self.n - 1)

    def gives_corner(self, s: ReversiState, cell: int) -> bool:
        """Is ``cell`` an X- or C-square next to an empty corner?"""
        occupied = s.discs[0] | s.discs[1]
        b = 1 << cell
        return any(not occupied & cb and b & (xb | cm) for cb, xb, cm in self.geo.near)

    def cell_name(self, cell: int) -> str:
        r, c = divmod(cell, self.n)
        return f"{FILES[c]}{self.n - r}"

    # --------------------------------------------------------------- symmetry
    def key(self, s: ReversiState) -> str:
        return f"{s.discs[0]:x}.{s.discs[1]:x}.{s.to_move}"

    def _board_string(self, s: ReversiState) -> str:
        d0, d1 = s.discs
        return "".join("X" if d0 >> i & 1 else "O" if d1 >> i & 1 else "."
                       for i in range(self.n * self.n))

    def canonical_key(self, s: ReversiState) -> str:
        """The smallest of the 8 rotated and mirrored boards."""
        b = self._board_string(s)
        return min("".join(b[j] for j in p) for p in _transforms(self.n, self.n, False)) \
            + str(s.to_move)

    def action_classes(self, s: ReversiState, actions: list[Action]) -> list[list[Action]]:
        """Moves that are the same decision up to a symmetry of the board."""
        b = self._board_string(s)
        cells = [a for a in actions if a != PASS]
        parent = {a: a for a in cells}

        def find(a):
            while parent[a] != a:
                parent[a] = parent[parent[a]]
                a = parent[a]
            return a

        for p in _transforms(self.n, self.n, False):
            if all(b[p[i]] == b[i] for i in range(len(b))):
                for a in cells:
                    if p[a] in parent:
                        parent[find(a)] = find(p[a])
        classes: dict = {}
        for a in cells:
            classes.setdefault(find(a), []).append(a)
        out = sorted(classes.values(), key=lambda c: min(c))
        return out + ([[PASS]] if PASS in actions else [])

    # -------------------------------------------------------------- heuristic
    def heuristic(self, s: ReversiState, player: int) -> float:
        """Square values, mobility and (late) the disc count, squashed to ``(-1, 1)``."""
        geo = self.geo
        me, them = s.discs[player], s.discs[1 - player]
        if s.over:
            a, b = me.bit_count(), them.bit_count()
            return 0.0 if a == b else (0.99 if a > b else -0.99)
        pos = (W_CORNER * ((me & geo.corners).bit_count() - (them & geo.corners).bit_count())
               + W_EDGE * ((me & geo.edges).bit_count() - (them & geo.edges).bit_count())
               + W_RING * ((me & geo.ring).bit_count() - (them & geo.ring).bit_count()))
        occupied = me | them
        for cb, xb, cm in geo.near:
            if occupied & cb:               # corner taken: its C-squares are plain edges
                pos += W_EDGE * ((me & cm).bit_count() - (them & cm).bit_count())
            else:
                pos += (W_X * ((me & xb).bit_count() - (them & xb).bit_count())
                        + W_C * ((me & cm).bit_count() - (them & cm).bit_count()))
        to_move = s.moves.bit_count()
        other = legal_bits(geo, s.discs[1 - s.to_move], s.discs[s.to_move]).bit_count()
        mine, theirs = (to_move, other) if s.to_move == player else (other, to_move)
        score = pos / 40 + 0.9 * (mine - theirs) / (mine + theirs + 2)
        empty = self.n * self.n - occupied.bit_count()
        late = max(0.0, 1.0 - empty / (0.3 * self.n * self.n))
        if late:
            a, b = me.bit_count(), them.bit_count()
            score += 1.5 * late * (a - b) / (a + b)
        return math.tanh(score)

    def policy_search(self) -> WindowSearch:
        """Alpha-beta with the corner, edge and mobility heuristic at the horizon.

        Four plies on 8 x 8 and six on 6 x 6 keep one game under half a second
        in CPython (the Lab plays many games in the browser).
        """
        depth = 4 if self.n == 8 else 6
        return WindowSearch(depth=depth, name=f"depth {depth}")

    # ------------------------------------------------------------- rule cards
    @staticmethod
    def _cells(candidates) -> list[int]:
        return [a for a in candidates if a != PASS]

    @pick("corner", "Take a corner",
          "A disc in a corner can never be flipped. Take one whenever you can.", "castle")
    def card_corner(self, s, candidates, player, rng):
        corners = [a for a in self._cells(candidates) if self.is_corner(a)]
        return rng.choice(corners) if corners else None

    @avoid("no-x", "Don't open a corner",
           "Stay off the squares next to an empty corner: they hand the corner to the "
           "opponent.", "barrier")
    def card_no_x(self, s, a, player):
        return a != PASS and self.gives_corner(s, int(a))

    @pick("greedy", "Flip the most", "Play the move that turns the most discs.", "pig")
    def card_greedy(self, s, candidates, player, rng):
        cells = self._cells(candidates)
        if not cells:
            return None
        sizes = {a: self.flips(s, a, player).bit_count() for a in cells}
        top = max(sizes.values())
        return rng.choice([a for a in cells if sizes[a] == top])

    @pick("quiet", "Quiet move",
          "Flip as few discs as possible: fewer of your discs means fewer moves for them.",
          "moon")
    def card_quiet(self, s, candidates, player, rng):
        cells = self._cells(candidates)
        if not cells:
            return None
        sizes = {a: self.flips(s, a, player).bit_count() for a in cells}
        low = min(sizes.values())
        return rng.choice([a for a in cells if sizes[a] == low])

    @pick("mobility", "Limit their moves",
          "Play the move that leaves the opponent the fewest legal moves.", "lock")
    def card_mobility(self, s, candidates, player, rng):
        cells = self._cells(candidates)
        if not cells:
            return None
        left = {a: self.replies(s, a, player) for a in cells}
        low = min(left.values())
        return rng.choice([a for a in cells if left[a] == low])

    @pick("edge", "Take an edge",
          "Play on the outer ring: edge discs can only be flipped along the edge.", "edge")
    def card_edge(self, s, candidates, player, rng):
        edges = [a for a in self._cells(candidates) if self.is_edge(a)]
        return rng.choice(edges) if edges else None

    # ----------------------------------------------------------- presentation
    def action_label(self, s, a) -> str:
        return "pass" if a == PASS else self.cell_name(int(a))

    def describe(self, s, a, player) -> str:
        if a == PASS:
            return "passes: no legal move"
        n = self.flips(s, int(a), player).bit_count()
        return f"plays {self.cell_name(int(a))}, flips {n}"

    def status(self, s: ReversiState, viewer: int | None) -> str:
        if s.over:
            a, b = self.scores(s)
            w = self.winner(s)
            if w is None:
                return f"Draw, {a} to {b}"
            return f"{self.seat_label(w)} wins {max(a, b)} to {min(a, b)}"
        who = "You" if s.to_move == viewer else self.seat_label(s.to_move)
        return f"{who} must pass" if not s.moves else ""

    def scene(self, s: ReversiState, viewer: int | None) -> dict:
        d0, d1 = s.discs
        moves = 0 if s.over else s.moves
        cells = []
        for i in range(self.n * self.n):
            owner = 0 if d0 >> i & 1 else 1 if d1 >> i & 1 else None
            if owner is not None:
                cells.append(scene.cell(pieces=[scene.piece(owner, "disc")],
                                        tone="last" if i == s.last else ""))
            elif moves >> i & 1:
                cells.append(scene.cell(HINT, action=i))
            else:
                cells.append(scene.cell())
        board = scene.grid(self.n, self.n, cells, coords=True, style="tiles")
        scores = self.scores(s)
        other = 0 if s.over else legal_bits(self.geo, s.discs[1 - s.to_move],
                                             s.discs[s.to_move]).bit_count()
        empty = self.n * self.n - sum(self.counts(s))
        w = self.winner(s) if s.over else None

        def sub(seat: int) -> str:
            if s.over:
                return f"+{empty} empty" if seat == w and empty else ""
            k = s.moves.bit_count() if seat == s.to_move else other
            return f"{k} move{'' if k == 1 else 's'}"

        players = [scene.player("You" if seat == viewer else self.seat_label(seat),
                                score=scores[seat], sub=sub(seat),
                                active=not s.over and seat == s.to_move, owner=seat)
                   for seat in range(2)]
        return scene.scene([board], players=players, status=self.status(s, viewer))
