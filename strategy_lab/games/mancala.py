"""Mancala, played by the Kalah rules: sow seeds, land in your store, capture.

Each player owns a row of pits (houses) and the store to their right. A
move sows all seeds of one pit counter-clockwise, one per pit, through the
mover's own store but never the opponent's. A last seed in your own store
earns another move; a last seed in your own empty pit captures the seeds
opposite. When one side runs out of seeds, the other side's seeds go to
their owner's store and the bigger store wins.

Design notes
------------
* The board is one list, counter-clockwise from seat 0's leftmost pit::

      seat 1:   [2p] ... [p+1]
      store 1 [2p+1]          [p] store 0
      seat 0:   [0]  ...  [p-1]

  so pit ``i`` and pit ``2p - i`` face each other.
* An action is the mover's own pit counted from their left, ``0 .. p-1``
  (``p - 1`` is next to their store). Labels count from 1.
* An extra turn keeps ``to_move`` on the same seat. Search, sessions and
  the lab just ask ``current_player`` again.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from strategy_lab.core import (
    Bot, Challenge, Game, Model, Param, Rulebook, Trivia, WindowSearch, avoid, pick, scene,
)
from strategy_lab.core.game import Action


@dataclass(slots=True)
class MancalaState:
    """Seeds per pit and store, whose turn it is, and what the last move did.

    ``path`` lists the pits the last move sowed into (in order, a pit may
    repeat on a long lap), ``start`` the pit it emptied, ``captured`` the two
    pits a capture emptied and ``gain`` the seeds it moved to the store.
    """

    board: list[int]
    to_move: int = 0
    path: tuple[int, ...] = ()
    start: int | None = None
    captured: tuple[int, ...] = ()
    gain: int = 0
    extra: bool = False
    over: bool = False


class Mancala(Game):
    id = "mancala"
    name = "Mancala"
    icon = "wheat"
    tagline = "Sow seeds around the board. Land in your store and go again."
    chapter = "trees"
    order = 30
    concepts = ("minimax", "game-tree", "heuristic", "solved-game")
    seat_names = ("Blue", "Red")
    max_steps = 400

    params = {
        "seeds": Param(4, "Seeds per pit", "Seeds in every pit at the start (3 to 6).",
                       min=3, max=6),
        "pits": Param(6, "Pits per side", "Pits in each player's row (4 to 6).", min=4, max=6),
        "empty_capture": Param(False, "Empty capture",
                               "A last seed in your own empty pit is captured even when "
                               "the pit opposite is empty."),
    }

    rulebook = Rulebook(
        summary="Two rows of pits filled with seeds and a store at each end. Players sow "
                "seeds around the board. Whoever collects more seeds in their store wins. "
                "These are the Kalah rules.",
        steps=(
            ("The board", "Your row is the one in front of you, your store the big pit on "
                          "your right. Every pit starts with 4 seeds. Blue moves first."),
            ("Sow", "Take all seeds from one of your pits. Drop them one by one into the "
                    "next pits counter-clockwise, into your own store too, but skip the "
                    "opponent's store."),
            ("Extra turn", "If your last seed lands in your store, you move again."),
            ("Capture", "If your last seed lands in an empty pit on your side and the pit "
                        "opposite holds seeds, that seed and all seeds opposite go to your "
                        "store."),
            ("The end", "When one player has no seeds left in their pits, the game ends. The "
                        "other player puts the seeds left on their side into their store. "
                        "The bigger store wins; a tie is a draw."),
        ),
        extra=(
            ("Empty capture", "With this option, a last seed in your own empty pit is "
                              "captured even when the pit opposite is empty."),
            ("Board size", "Kalah(h, s) has h pits per side and s seeds per pit. The "
                           "standard game is Kalah(6, 4). Here you can play 4 to 6 pits "
                           "and 3 to 6 seeds."),
            ("Perfect play", "Kalah(6, 4) is a proven win by 8 seeds for the first player."),
        ),
        source="https://en.wikipedia.org/wiki/Kalah",
    )

    trivia = Trivia(
        names=(
            ("Kalah", "the rule set played here, a modern member of the mancala family"),
            ("Kalahari", "a name sometimes used, possibly a false link to the Kalahari "
                         "Desert"),
            ("Mancala", "the ancient family of sowing games Kalah belongs to"),
        ),
        variants=(
            ("Empty Capture", "A last seed in your own empty pit is captured even when the "
                              "pit opposite is empty. A switch in the settings."),
            ("Seed On", "No captures at all when the last seed lands in an empty pit."),
            ("Clockwise", "Some players sow clockwise instead."),
            ("Pie rule", "Used to balance the first player's advantage."),
        ),
        facts=(
            ("Patent", "William Julius Champion Jr. patented and sold the Kalah board in "
                       "the United States in the 1950s."),
            ("Solved", "Three-, four-, five- and six-seed Kalah are solved: the first "
                       "player always wins with perfect play."),
        ),
        source="https://en.wikipedia.org/wiki/Kalah",
    )

    models = (
        Model("board", "Pits and stores", True,
              state="the seeds in each of the 12 pits and 2 stores, plus whose turn it is",
              size="at most 6.6 x 10^12 ways to spread 48 seeds over 14 pits, far fewer "
                   "reachable",
              actions="your pits that hold seeds: at most 6",
              transition="sowing is deterministic. After an extra turn you act again; "
                         "otherwise the opponent replies and is part of the environment",
              reward="+1 win / 0 draw / -1 loss at the end; gamma = 1",
              note="Complete and Markov. Seeds are identical, so the counts say "
                   "everything."),
        Model("mover", "Board seen from the mover", True,
              state="the same counts, rotated so the mover's pits and store come first",
              size="half as many positions: both seats share one table",
              actions="pit 1 to 6 counted from your left",
              transition="same as above",
              reward="+1 win / 0 draw / -1 loss at the end; gamma = 1",
              note="Blue and Red face the same situations. Writing the board from the "
                   "mover's side lets one value table serve both seats."),
        Model("stores", "Store difference", False,
              state="your store minus the opponent's store",
              size="a few dozen values",
              actions="your pits that hold seeds",
              transition="not decided by the state: the same lead can be one move away "
                         "from a big capture either way",
              reward="+1 win / 0 draw / -1 loss at the end; gamma = 1",
              note="Not Markov, but the search bot uses exactly this at its horizon. "
                   "Looking deeper makes up for the poor state."),
    )

    bots = (
        Bot("randy", "Randy Rookie", "Sows from a random pit.", 1, icon="dice"),
        Bot("eli", "Eager Eli", "Takes every extra turn and every capture he sees.", 2,
            cards=("extra", "capture"), icon="bolt"),
        Bot("gus", "Guarded Gus", "Extra turns and captures first, never leaves his seeds "
            "open to a capture, sows near his store.", 3,
            cards=("extra", "capture", "guard", "nearest"), icon="shield"),
        Bot("kai", "Counting Kai", "Looks eight sowings ahead and counts the stores.", 4,
            policy="policy_search", icon="brain"),
    )

    challenges = (
        Challenge("finish", "Play a game to the end", "finish"),
        Challenge("beat-eli", "Beat Eager Eli", "win", 1, bot="eli"),
        Challenge("tree", "Open the game-tree lens", "lens", 1, lens="tree"),
        Challenge("beat-gus", "Beat Guarded Gus", "win", 2, bot="gus"),
        Challenge("stack-eli", "Build a card stack that beats Eager Eli in 60% of 100 "
                  "games", "sim", 3, bot="eli", metric="winrate", value=0.6),
    )

    def __init__(self, **params) -> None:
        super().__init__(**params)
        self.pits = int(self.p["pits"])
        self.seeds = int(self.p["seeds"])
        self.empty_capture = bool(self.p["empty_capture"])
        self.total = 2 * self.pits * self.seeds

    # ------------------------------------------------------------- geometry
    def house(self, seat: int, a: int) -> int:
        """Board index of ``seat``'s pit ``a`` (counted from their left)."""
        return a + seat * (self.pits + 1)

    def store(self, seat: int) -> int:
        return self.pits + seat * (self.pits + 1)

    def opposite(self, i: int) -> int:
        return 2 * self.pits - i

    def owner(self, i: int) -> int:
        return 0 if i <= self.pits else 1

    def side(self, s: MancalaState, seat: int) -> int:
        """Seeds in ``seat``'s pits (not the store)."""
        lo = self.house(seat, 0)
        return sum(s.board[lo:lo + self.pits])

    # ------------------------------------------------------------------ rules
    def initial_state(self) -> MancalaState:
        p = self.pits
        board = [self.seeds] * p + [0] + [self.seeds] * p + [0]
        return MancalaState(board)

    def copy_state(self, s: MancalaState) -> MancalaState:
        return MancalaState(s.board[:], s.to_move, s.path, s.start, s.captured, s.gain,
                            s.extra, s.over)

    def current_player(self, s: MancalaState) -> int:
        return s.to_move

    def legal_actions(self, s: MancalaState) -> list[Action]:
        if s.over:
            return []
        lo = self.house(s.to_move, 0)
        b = s.board
        # Nearest the store first: a good move order for alpha-beta.
        return [a for a in range(self.pits - 1, -1, -1) if b[lo + a]]

    def move(self, s: MancalaState, a: Action) -> None:
        p, b, me = self.pits, s.board, s.to_move
        n = 2 * p + 2
        i = self.house(me, int(a))
        seeds, b[i] = b[i], 0
        skip, mine = self.store(1 - me), self.store(me)
        path = []
        j = i
        while seeds:
            j = j + 1 if j + 1 < n else 0
            if j == skip:
                continue
            b[j] += 1
            seeds -= 1
            path.append(j)
        s.path, s.start = tuple(path), i
        s.captured, s.gain = (), 0
        s.extra = j == mine
        lo = self.house(me, 0)
        if lo <= j < lo + p and b[j] == 1:
            opp = 2 * p - j
            if b[opp] or self.empty_capture:
                s.gain = b[opp] + 1
                b[mine] += s.gain
                b[opp] = b[j] = 0
                s.captured = (j, opp)
        left0, left1 = sum(b[0:p]), sum(b[p + 1:2 * p + 1])
        if not left0 or not left1:
            b[p] += left0
            b[2 * p + 1] += left1
            for k in range(p):
                b[k] = b[p + 1 + k] = 0
            s.over = True
        if not s.extra and not s.over:
            s.to_move = 1 - me

    def is_terminal(self, s: MancalaState) -> bool:
        return s.over

    def winner(self, s: MancalaState) -> int | None:
        a, b = s.board[self.store(0)], s.board[self.store(1)]
        return None if a == b else (0 if a > b else 1)

    # ---------------------------------------------------------------- helpers
    def lands_in_store(self, s: MancalaState, a: int, player: int) -> bool:
        """Does the last seed of ``player``'s pit ``a`` land in their store?"""
        k = s.board[self.house(player, a)]
        return k > 0 and (k - (self.pits - a)) % (2 * self.pits + 1) == 0

    def threat(self, s: MancalaState, player: int) -> int:
        """Most of ``player``'s seeds the opponent could capture right now."""
        if s.over or s.to_move == player:
            return 0
        worst = 0
        for a in self.legal_actions(s):
            after = self.apply_action(s, a)
            if after.captured:
                worst = max(worst, after.gain - 1)
        return worst

    def sown_across(self, s: MancalaState, a: int, player: int) -> int:
        """How many seeds pit ``a`` would drop into the opponent's pits."""
        k = s.board[self.house(player, a)]
        own = self.pits - a                     # pits left on my side plus my store
        lap = 2 * self.pits + 1
        full, rest = divmod(k, lap)
        return full * self.pits + max(0, min(rest - own, self.pits))

    # -------------------------------------------------------------- heuristic
    def heuristic(self, s: MancalaState, player: int) -> float:
        """Store difference, squashed to ``(-1, 1)``; a store past half has won."""
        mine, theirs = s.board[self.store(player)], s.board[self.store(1 - player)]
        half = self.total / 2
        if mine > half:
            return 0.99
        if theirs > half:
            return -0.99
        return math.tanh((mine - theirs) / max(4.0, self.total / 8))

    def policy_search(self) -> WindowSearch:
        """Alpha-beta eight plies deep, scoring the store difference at the horizon."""
        return WindowSearch(depth=8, name="depth 8")

    # ------------------------------------------------------------- rule cards
    @pick("extra", "Extra turn",
          "If a pit's last seed lands in your store, sow it and move again. Nearest the "
          "store first.", "bolt")
    def card_extra(self, s, candidates, player, rng):
        hits = [a for a in candidates if self.lands_in_store(s, a, player)]
        return max(hits) if hits else None

    @pick("capture", "Biggest capture",
          "End in your own empty pit across from the most seeds.", "fist")
    def card_capture(self, s, candidates, player, rng):
        gains = {a: self.apply_action(s, a).gain for a in candidates}
        top = max(gains.values(), default=0)
        if top <= 0:
            return None
        return rng.choice([a for a in candidates if gains[a] == top])

    @avoid("guard", "Guard your seeds",
           "Don't make a move after which the opponent can capture your seeds.", "shield")
    def card_guard(self, s, a, player):
        return self.threat(self.apply_action(s, a), player) > 0

    @pick("nearest", "Sow near your store",
          "Play the pit closest to your store: it puts fewest seeds on their side.",
          "house")
    def card_nearest(self, s, candidates, player, rng):
        return max(candidates) if candidates else None

    @pick("hoard", "Keep seeds home",
          "Play the pit that drops the fewest seeds into the opponent's pits. Seeds on "
          "your side are yours at the end.", "pig")
    def card_hoard(self, s, candidates, player, rng):
        across = {a: self.sown_across(s, a, player) for a in candidates}
        low = min(across.values(), default=0)
        if low == max(across.values(), default=0):
            return None
        return rng.choice([a for a in candidates if across[a] == low])

    # ----------------------------------------------------------- presentation
    def action_label(self, s, a) -> str:
        return f"pit {int(a) + 1}"

    def describe(self, s, a, player) -> str:
        after = self.apply_action(s, a)
        k = s.board[self.house(player, int(a))]
        text = f"sows pit {int(a) + 1} ({k} seed{'' if k == 1 else 's'})"
        if after.captured:
            text += f", captures {after.gain}"
        if after.extra:
            text += ", extra turn"
        return text

    def status(self, s: MancalaState, viewer: int | None) -> str:
        if s.over:
            a, b = s.board[self.store(0)], s.board[self.store(1)]
            w = self.winner(s)
            if w is None:
                return f"Draw, {a} to {b}"
            return f"{self.seat_label(w)} wins {max(a, b)} to {min(a, b)}"
        if s.extra:
            return "Extra turn for you" if s.to_move == viewer else \
                f"Extra turn for {self.seat_label(s.to_move)}"
        return ""

    def _note(self, s: MancalaState) -> str:
        if s.start is None:
            return ""
        parts = []
        if s.captured:
            parts.append(f"captured {s.gain}")
        if s.extra and not s.over:
            parts.append("extra turn")
        if s.over:
            parts.append("game over")
        return ", ".join(parts).capitalize()

    def scene(self, s: MancalaState, viewer: int | None) -> dict:
        p, b = self.pits, s.board
        bottom = viewer if viewer in (0, 1) else 0
        top = 1 - bottom
        hot = set(s.path)
        end = s.path[-1] if s.path else None
        live = set(self.legal_actions(s))

        def pit(i: int) -> dict:
            seat = self.owner(i)
            a = i - self.house(seat, 0)
            return {"n": b[i], "owner": seat, "label": str(a + 1),
                    "action": a if seat == s.to_move and a in live else None,
                    "hot": i in hot or None, "end": i == end or None,
                    "from": i == s.start or None, "cap": i in s.captured or None}

        def store(seat: int) -> dict:
            i = self.store(seat)
            return {"n": b[i], "owner": seat, "hot": i in hot or None,
                    "end": i == end or None}

        part = scene.custom(
            "mancala", pits=p,
            top=[pit(self.house(top, a)) for a in range(p - 1, -1, -1)],
            bottom=[pit(self.house(bottom, a)) for a in range(p)],
            left=store(top), right=store(bottom),
            note=self._note(s),
        )
        players = [scene.player("You" if seat == viewer else self.seat_label(seat),
                                score=b[self.store(seat)],
                                sub=f"{self.side(s, seat)} in pits",
                                active=not s.over and seat == s.to_move, owner=seat)
                   for seat in range(2)]
        return scene.scene([part], players=players, status=self.status(s, viewer))
