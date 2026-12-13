"""Liar's Dice: everyone rolls in secret, then bids on all the dice on the table.

Rules as played here follow the "single hand" game of the Wikipedia article
(linked in the rulebook), for one round:

* Every player rolls ``dice`` dice (default 3; the article uses five) and
  sees only their own. Each roll is a chance node, private to its owner.
* Seat 0 opens. A bid names a quantity and a face: ``"3-5"`` claims that at
  least three of *all* dice show a 5. With ``wild`` ones (on by default)
  every 1 also counts for the face of the bid.
* In turn, each player raises or calls ``"liar"``. A raise is a higher
  quantity of any face, or the same quantity of a higher face (the first
  bidding variant the article lists).
* "Liar" reveals all dice. If the bid holds, the bidder wins the round, else
  the caller wins. Returns: winner +1, loser -1, everyone else 0. The full
  game (the loser drops a die, the last player with dice wins) is a chain
  of such rounds and is not modelled.

The phone board shows six quantities at a time, so a bid may name at most
five dice more than the current bid (the opening bid at most six). With six
dice in play or fewer, which includes the default table, this limits
nothing.

Odds
----
For a bid of ``q`` dice showing face ``f``, a player knows their own count
``k`` and that each of the ``u`` hidden dice shows ``f`` with probability
``p = 1/6`` (``1/3`` with wild ones for faces 2 to 6). The bid holds with
the binomial tail ``P(Bin(u, p) >= q - k)``. The "Play the odds" card and
the top bot are built on that number.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from functools import lru_cache
from itertools import combinations_with_replacement

from strategy_lab.core import (
    CHANCE,
    TERMINAL,
    Bot,
    Challenge,
    Model,
    Param,
    Policy,
    Rulebook,
    Trivia,
    avoid,
    pick,
    scene,
)
from strategy_lab.core.game import Action
from strategy_lab.families.dice import DiceGame, DiceState

LIAR = "liar"
FACES = (1, 2, 3, 4, 5, 6)
#: Rows of the bid board (quantities shown at a time).
BOARD_ROWS = 6


@dataclass(kw_only=True)
class LiarsState(DiceState):
    #: Per seat the dice, sorted; empty until that seat has rolled.
    dice: list[list[int]] = field(default_factory=list)
    #: ``(seat, quantity, face)`` of every bid, in order.
    bids: list[tuple[int, int, int]] = field(default_factory=list)
    caller: int = -1
    winner: int = -1
    loser: int = -1


@lru_cache(maxsize=None)
def roll_outcomes(k: int) -> tuple[tuple[str, float], ...]:
    """All sorted rolls of ``k`` dice as digit strings (``"133"``), with probabilities."""
    out = []
    for combo in combinations_with_replacement(FACES, k):
        ways = math.factorial(k)
        for face in set(combo):
            ways //= math.factorial(combo.count(face))
        out.append(("".join(map(str, combo)), ways / 6 ** k))
    return tuple(out)


@lru_cache(maxsize=None)
def tail(u: int, need: int, p: float) -> float:
    """``P(Bin(u, p) >= need)``: at least ``need`` of ``u`` hidden dice show the face."""
    if need <= 0:
        return 1.0
    if need > u:
        return 0.0
    return sum(math.comb(u, x) * p ** x * (1 - p) ** (u - x) for x in range(need, u + 1))


def split(a: Action) -> tuple[int, int]:
    """``"3-5"`` -> ``(3, 5)``: quantity, face."""
    q, f = str(a).split("-")
    return int(q), int(f)


def safest(bids: list[Action], odds: dict) -> Action | None:
    """The bid most likely to hold; among equally safe bids the highest one.

    ``bids`` come in ascending order. A high bid that is just as safe leaves
    the next player less room.
    """
    if not bids:
        return None
    top = max(odds[a] for a in bids)
    return [a for a in bids if odds[a] >= top - 1e-12][-1]


class OddsPolicy(Policy):
    """The odds of every bid, with a belief about what the other bidders hold.

    A hidden die of a player who has not bid shows each face with
    probability 1/6. A player who has bid face ``f`` is believed to show
    ``f`` on each die with probability ``trust`` (the rest spread over the
    other faces): a bid is evidence, not proof. From these per-die chances the
    policy computes, per face, the exact distribution of the hidden count (a
    sum of unequal coins) and so the chance that each bid holds.

    It calls "liar" when the call wins more often than its best raise would
    hold, and else makes the raise most likely to hold (the highest among
    equally safe ones: it leaves the next player less room). With probability ``bluff`` it raises on a face it does not hold
    instead, if that bid still holds half the time, so its bids do not give
    its dice away.
    """

    def __init__(self, trust: float = 0.5, bluff: float = 0.1, name: str = "odds"):
        self.trust, self.bluff, self.name = trust, bluff, name

    def die_chances(self, game: "LiarsDice", s: LiarsState, player: int) -> list[list[float]]:
        """Per hidden die, the chance of each face (index 1..6)."""
        last: dict[int, int] = {}
        for seat, _, face in s.bids:
            if seat != player:
                last[seat] = face
        out = []
        for seat in range(game.num_players):
            if seat == player:
                continue
            chances = [0.0] + [1 / 6] * 6
            if seat in last:
                chances = [0.0] + [(1 - self.trust) / 5] * 6
                chances[last[seat]] = self.trust
            out += [chances] * len(s.dice[seat])
        return out

    def count_odds(self, game: "LiarsDice", s: LiarsState, player: int) -> dict[int, list[float]]:
        """Per face, ``P(exactly k hidden dice count for it)`` for every ``k``."""
        dice = self.die_chances(game, s, player)
        out = {}
        for f in FACES:
            dist = [1.0]
            for d in dice:
                p = d[f] + (d[1] if game.wild and f != 1 else 0.0)
                nxt = [0.0] * (len(dist) + 1)
                for k, v in enumerate(dist):
                    nxt[k] += v * (1 - p)
                    nxt[k + 1] += v * p
                dist = nxt
            out[f] = dist
        return out

    @staticmethod
    def holds(game, s, player, odds: dict, q: int, f: int) -> float:
        need = q - game.own_count(s, player, f)
        return 1.0 if need <= 0 else sum(odds[f][need:])

    def act(self, game, s, player, rng):
        legal = game.legal_actions(s)
        counts = self.count_odds(game, s, player)
        bids = [a for a in legal if a != LIAR]
        odds = {a: self.holds(game, s, player, counts, *split(a)) for a in bids}
        if bids and rng.random() < self.bluff:
            mine = set(s.dice[player])
            fakes = [a for a in bids if split(a)[1] not in mine and split(a)[1] != 1
                     and odds[a] >= 0.5]
            if fakes:
                return fakes[0]
        best = safest(bids, odds)
        if LIAR in legal:
            _, q, f = s.bids[-1]
            call_wins = 1.0 - self.holds(game, s, player, counts, q, f)
            if best is None or call_wins > odds[best]:
                return LIAR
        return best

    def trace(self, game, s, player):
        if not s.bids:
            return {}
        _, q, f = s.bids[-1]
        counts = self.count_odds(game, s, player)
        return {"bid_holds": round(self.holds(game, s, player, counts, q, f), 3)}


class LiarsDice(DiceGame):
    id = "liarsdice"
    name = "Liar's Dice"
    icon = "dices"
    tagline = "Bid on dice you cannot see, or call the last bid a lie."
    chapter = "hidden"
    order = 15
    concepts = ("probability", "expected-value", "bluffing", "imperfect-information",
                "belief", "risk")
    num_players = 2
    perfect_information = False
    max_steps = 400
    seat_names = ()

    params = {
        "players": Param(2, "Players", "How many players roll.", min=2, max=4),
        "dice": Param(3, "Dice each", "Dice per player (the source uses five).", min=1, max=5),
        "wild": Param(True, "Wild ones", "Ones count as every face of a bid on 2 to 6."),
    }

    rulebook = Rulebook(
        summary="Everyone rolls dice in secret, then bids on how many dice of one face lie "
                "on the whole table. Raise the bid, or call it a lie.",
        steps=(
            ("Roll", "Each player rolls 3 dice under a cup and sees only their own."),
            ("Bid", "Name a quantity and a face. '3 x 5' says: at least three of all the "
                    "dice show a 5."),
            ("Raise", "The next player bids higher: more dice of any face, or the same "
                      "number of a higher face."),
            ("Liar!", "Or they call 'Liar!' on the last bid, and all dice are shown."),
            ("Who wins", "If at least that many dice show the face (ones count too), the "
                         "bidder wins. Else the caller wins."),
        ),
        extra=(
            ("Wild ones", "A 1 counts as the face of any bid on 2 to 6. Switch it off in "
                          "the settings."),
            ("One round", "In the full game the loser of a round loses a die and the last "
                          "player with dice wins. Here a game is one round: the winner gets "
                          "+1, the loser -1, the others 0."),
            ("Bid board", "Tap a cell to bid: row = how many, column = which face. A bid may "
                          "name at most 5 dice more than the current one (the first bid at "
                          "most 6), so every bid fits on the phone. With 6 dice in play or "
                          "fewer this changes nothing."),
            ("Dice", "The source plays with five dice each. Three keeps a round short; set "
                     "1 to 5 in the settings."),
        ),
        source="https://en.wikipedia.org/wiki/Liar%27s_dice",
    )

    trivia = Trivia(
        names=(
            ("Dudo", "Inca Empire, then Latin America"),
            ("Call My Bluff (Bluff)", "Germany, Spiel des Jahres 1993"),
        ),
        variants=(
            ("Other raises", "Some tables let you raise only the quantity of the same face, "
                             "or reset the quantity with a higher face."),
            ("Common hand", "A two-player version: you call poker hands on your own dice "
                            "and may re-roll some of them before you raise."),
        ),
        facts=(
            ("Old game", "It began in the 15th century as Dudo in the Inca Empire and came "
                         "to Europe with the Spanish conquistadors."),
            ("Quick odds", "The expected count of a face among hidden dice is one sixth of "
                           "them. A bid of that count, rounded down, holds more than half "
                           "the time."),
        ),
        source="https://en.wikipedia.org/wiki/Liar%27s_dice",
    )

    models = (
        Model("bid", "Your dice + the current bid", False,
              state="your dice and the bid on the table",
              size="about 10^3 states for 3 dice each (56 rolls x 18 bids)",
              actions="every higher bid, or 'liar'",
              transition="the others' dice are hidden and their reply depends on them: "
                         "from your seat it is random",
              reward="+1 if you win the round, -1 if you lose it, 0 else; gamma = 1",
              note="Enough to compute the odds of the bid. Not Markov: who bid what "
                   "earlier is evidence about the hidden dice, and it is dropped."),
        Model("infoset", "Your dice + every bid (information set)", True,
              state="your dice plus the whole bid history",
              size="grows with every bid: millions of sequences",
              actions="every higher bid, or 'liar'",
              transition="the next bid depends on dice you cannot see",
              reward="+1 / -1 / 0 at the end; gamma = 1",
              note="Exactly what you know. Game theory solves games on information sets "
                   "like this one, as for Kuhn poker."),
        Model("belief", "Your dice + a belief about the hidden dice", "approx",
              state="your dice plus, per face, a probability for how many hidden dice show "
                    "it (bids shift it)",
              size="a distribution per face",
              actions="every higher bid, or 'liar'",
              reward="the chance to win the round; gamma = 1",
              note="How the top bot thinks: binomial odds, nudged by what the others bid. "
                   "Only as good as its guess of how honest they are."),
    )

    bots = (
        Bot("randy", "Randy Rookie", "Bids at random and almost never calls.", 1,
            icon="dice"),
        Bot("anton", "Average Anton", "Calls a bid above the average count, else makes the "
            "smallest raise.", 2, cards=("call-high", "small"), icon="scale"),
        Bot("hanna", "Honest Hanna", "Never overbids, calls above the average, backs a face "
            "she shares with the bidder, else bids what she holds.", 3,
            cards=("call-high", "no-overbid", "trust", "hold"), icon="handshake"),
        Bot("olga", "Odds Olga", "Computes the odds of every bid, reads the others' bids as "
            "hints and bluffs now and then.", 4, policy="olga_policy",
            icon="percent"),
    )

    challenges = (
        Challenge("finish", "Play a round to the end", "finish"),
        Challenge("beat-anton", "Beat Average Anton", "win", 1, bot="anton"),
        Challenge("beat-olga", "Beat Odds Olga", "win", 2, bot="olga"),
        Challenge("stack-hanna", "Build a card stack that beats Honest Hanna in 55% of 100 "
                  "rounds", "sim", 3, bot="hanna", metric="winrate", value=0.55),
    )

    def __init__(self, **params) -> None:
        super().__init__(**params)
        self.num_players = int(self.p["players"])
        self.dice_each = int(self.p["dice"])
        self.wild = bool(self.p["wild"])
        self.total_dice = self.num_players * self.dice_each
        self.rows = min(self.total_dice, BOARD_ROWS)

    # ------------------------------------------------------------------ rules
    def initial_state(self) -> LiarsState:
        return LiarsState(to_move=CHANCE, turn=0,
                          dice=[[] for _ in range(self.num_players)])

    def is_terminal(self, s: LiarsState) -> bool:
        return s.winner >= 0

    def chance_outcomes(self, s: LiarsState) -> list[tuple[Action, float]]:
        return list(roll_outcomes(self.dice_each))

    def resolve_chance(self, s: LiarsState, outcome: Action) -> None:
        s.dice[s.turn] = [int(ch) for ch in str(outcome)]
        s.turn += 1
        if s.turn == self.num_players:
            s.turn = 0
            s.to_move = 0
        else:
            s.to_move = CHANCE

    def counts_for(self, die: int, face: int) -> bool:
        """Does a die showing ``die`` count for a bid on ``face``?"""
        return die == face or (self.wild and die == 1)

    def count(self, s: LiarsState, face: int) -> int:
        """How many of all dice count for ``face``."""
        return sum(1 for hand in s.dice for d in hand if self.counts_for(d, face))

    def face_odds(self, face: int) -> float:
        """Chance that one hidden die counts for ``face``."""
        return 1 / 3 if self.wild and face != 1 else 1 / 6

    def current_bid(self, s: LiarsState) -> tuple[int, int, int] | None:
        return s.bids[-1] if s.bids else None

    def window(self, s: LiarsState) -> tuple[int, int]:
        """The quantities on the bid board: ``(lowest, highest)``."""
        q = s.bids[-1][1] if s.bids else 1
        lo = max(1, min(q, self.total_dice - self.rows + 1))
        return lo, lo + self.rows - 1

    def is_raise(self, s: LiarsState, q: int, f: int) -> bool:
        if not s.bids:
            return True
        _, q0, f0 = s.bids[-1]
        return q > q0 or (q == q0 and f > f0)

    def legal_actions(self, s: LiarsState) -> list[Action]:
        lo, hi = self.window(s)
        acts: list[Action] = [f"{q}-{f}" for q in range(lo, hi + 1) for f in FACES
                              if self.is_raise(s, q, f)]
        if s.bids:
            acts.append(LIAR)
        return acts

    def play(self, s: LiarsState, action: Action) -> None:
        if action == LIAR:
            seat, q, f = s.bids[-1]
            s.caller = s.turn
            holds = self.count(s, f) >= q
            s.winner, s.loser = (seat, s.turn) if holds else (s.turn, seat)
            s.to_move = TERMINAL
            return
        q, f = split(action)
        s.bids.append((s.turn, q, f))
        s.turn = (s.turn + 1) % self.num_players
        s.to_move = s.turn

    def returns(self, s: LiarsState) -> list[float]:
        out = [0.0] * self.num_players
        if s.winner >= 0:
            out[s.winner], out[s.loser] = 1.0, -1.0
        return out

    # ------------------------------------------------------------ hidden info
    def observation(self, s: LiarsState, player: int) -> str:
        own = "".join(map(str, s.dice[player]))
        bids = " ".join(f"{seat}:{q}-{f}" for seat, q, f in s.bids)
        end = f"|winner:{s.winner}" if s.winner >= 0 else ""
        return f"p{player}|dice:{own}|bids:{bids}|n:{self.total_dice}{end}"

    def privacy(self, s: LiarsState, a: Action, player: int):
        return (s.turn,) if player == CHANCE else None

    def describe_hidden(self, s: LiarsState, a: Action, player: int) -> str:
        return f"rolls {self.dice_each} dice for {self.seat_label(s.turn)}"

    # ----------------------------------------------------------- presentation
    def outcome_label(self, s: LiarsState, a: Action) -> str:
        return " ".join(str(a))

    def describe_chance(self, s: LiarsState, a: Action) -> str:
        return f"rolls {' '.join(str(a))} for {self.seat_label(s.turn)}"

    def move_label(self, s: LiarsState, a: Action) -> str:
        if a == LIAR:
            return "Liar!"
        q, f = split(a)
        return f"{q} x {f}"

    def describe(self, s: LiarsState, a: Action, player: int) -> str:
        if a == LIAR:
            _, q, f = s.bids[-1]
            return f"calls Liar! on {q} x {f}"
        return f"bids {self.move_label(s, a)}"

    def status(self, s: LiarsState, viewer: int | None) -> str:
        if self.is_terminal(s):
            if viewer is None:
                return f"{self.seat_label(s.winner)} wins"
            return "You win" if s.winner == viewer else (
                "You lose" if s.loser == viewer else "Round over")
        if s.to_move == CHANCE:
            return "Rolling"
        return "Your bid" if s.to_move == viewer else ""

    def _bid_text(self, s: LiarsState, viewer: int | None) -> str:
        if self.is_terminal(s):
            _, q, f = s.bids[-1]
            n = self.count(s, f)
            ones = " with ones" if self.wild and f != 1 else ""
            return f"{n} dice show {f}{ones}: the bid {'holds' if n >= q else 'fails'}"
        if not s.bids:
            return "No bid yet" + (": ones are wild" if self.wild else "")
        seat, q, f = s.bids[-1]
        return f"Bid {q} x {f} by {self.seat_name(seat, viewer)}"

    def _board(self, s: LiarsState, legal: set, viewer: int | None) -> dict:
        lo, hi = self.window(s)
        who = {(q, f): seat for seat, q, f in s.bids}
        last = s.bids[-1][1:] if s.bids else None
        live = not self.is_terminal(s)
        cells = []
        for q in range(lo, hi + 1):
            cells.append(scene.cell(f"{q} x", tone="muted"))
            for f in FACES:
                a = f"{q}-{f}"
                if (q, f) in who:            # a bid made: a token in the bidder's color
                    token = scene.piece(who[(q, f)], "token", label=str(f))
                    cells.append(scene.cell(pieces=[token],
                                            tone="last" if (q, f) == last else ""))
                elif live and self.is_raise(s, q, f):
                    cells.append(scene.cell(str(f), action=a if a in legal else None))
                else:                        # below the bid: no longer possible
                    cells.append(scene.cell(tone="muted"))
        return scene.grid(self.rows, 7, cells, style="tiles",
                          caption=self._bid_text(s, viewer))

    def scene(self, s: LiarsState, viewer: int | None) -> dict:
        n = self.num_players
        over = self.is_terminal(s)
        live = not over and s.to_move >= 0
        legal = set(self.legal_actions(s)) if live and s.to_move == viewer else set()
        first = 0 if viewer is None else viewer
        bid = s.bids[-1] if s.bids else None
        parts = []
        for k in range(n):
            seat = (first + k) % n
            rolled = bool(s.dice[seat])
            show = rolled and (over or viewer is None or seat == viewer)
            values = s.dice[seat] if show else ["?"] * self.dice_each
            held = None
            if over and show and bid:
                held = [self.counts_for(d, bid[2]) for d in values]
            name = self.seat_name(seat, viewer)
            caption = "Your dice" if seat == viewer else f"{name}: {self.dice_each} dice"
            parts.append(self.dice_part(values, held=held, caption=caption,
                                        fresh=s.fresh and seat == viewer))
        parts.append(self._board(s, legal, viewer))
        parts.append(scene.buttons([(LIAR if LIAR in legal else None, "Liar!")]))
        players = self.scoreboard(s, viewer, sub=lambda i: self._seat_bids(s, i))
        return scene.scene(parts, players=players, status=self.status(s, viewer))

    def _seat_bids(self, s: LiarsState, seat: int) -> str:
        mine = [f"{q}x{f}" for who, q, f in s.bids if who == seat][-3:]
        if s.winner == seat:
            return "wins the round"
        if s.loser == seat:
            return "loses the round"
        return "bids " + " ".join(mine) if mine else f"{self.dice_each} dice"

    # -------------------------------------------------------------- policies
    def olga_policy(self) -> Policy:
        # With more players most bids are forced raises, so each one says less.
        return OddsPolicy(trust=0.5 if self.num_players == 2 else 0.3, name="Odds Olga")

    # ------------------------------------------------------------- rule cards
    def own_count(self, s: LiarsState, player: int, face: int) -> int:
        return sum(1 for d in s.dice[player] if self.counts_for(d, face))

    def expected(self, s: LiarsState, player: int, face: int) -> float:
        """Your dice of ``face`` plus the average count among the hidden dice."""
        hidden = self.total_dice - len(s.dice[player])
        return self.own_count(s, player, face) + hidden * self.face_odds(face)

    def holds_for(self, s: LiarsState, player: int, q: int, f: int) -> float:
        hidden = self.total_dice - len(s.dice[player])
        return tail(hidden, q - self.own_count(s, player, f), self.face_odds(f))

    @staticmethod
    def _bids(candidates) -> list[Action]:
        return [a for a in candidates if a != LIAR]

    @pick("odds", "Play the odds",
          "Call when the call wins more often than your best raise would hold. Else make "
          "the raise most likely to hold (the highest of equally safe ones).", "percent")
    def card_odds(self, s, candidates, player, rng):
        bids = self._bids(candidates)
        odds = {a: self.holds_for(s, player, *split(a)) for a in bids}
        best = safest(bids, odds)
        if LIAR in candidates and s.bids:
            _, q, f = s.bids[-1]
            if best is None or 1 - self.holds_for(s, player, q, f) > odds[best]:
                return LIAR
        return best

    @pick("call-high", "Call above the average",
          "Call 'Liar!' when the bid is more than your own dice of that face plus the "
          "average count among the hidden dice.", "eye")
    def card_call_high(self, s, candidates, player, rng):
        if LIAR not in candidates or not s.bids:
            return None
        _, q, f = s.bids[-1]
        return LIAR if q > self.expected(s, player, f) else None

    @pick("hold", "Bid what you hold",
          "Raise on the face you hold the most of (wild ones included), as cheaply as "
          "you can.", "hand")
    def card_hold(self, s, candidates, player, rng):
        bids = self._bids(candidates)
        if not bids:
            return None
        face = max(FACES, key=lambda f: (self.own_count(s, player, f), f))
        mine = [a for a in bids if split(a)[1] == face]
        return mine[0] if mine else None

    @pick("small", "Smallest raise", "Make the cheapest bid on the board.", "footprints")
    def card_small(self, s, candidates, player, rng):
        bids = self._bids(candidates)
        return bids[0] if bids else None

    @pick("bluff", "Bluff now and then",
          "One time in four, raise on a face you do not hold, so your bids do not give "
          "your dice away.", "sparkle")
    def card_bluff(self, s, candidates, player, rng):
        if rng.random() >= 0.25:
            return None
        mine = set(s.dice[player])
        fakes = [a for a in self._bids(candidates) if split(a)[1] not in mine]
        return fakes[0] if fakes else None

    @pick("trust", "Trust the bidder",
          "If you hold the face of the last bid too, raise on that same face.", "handshake")
    def card_trust(self, s, candidates, player, rng):
        if not s.bids or s.bids[-1][0] == player:
            return None
        face = s.bids[-1][2]
        if not any(d == face for d in s.dice[player]):
            return None
        same = [a for a in self._bids(candidates) if split(a)[1] == face]
        return same[0] if same else None

    @avoid("no-overbid", "Never overbid",
           "Do not bid more dice of a face than you hold plus the average among the "
           "hidden dice.", "barrier")
    def card_no_overbid(self, s, action, player):
        if action == LIAR:
            return False
        q, f = split(action)
        return q > self.expected(s, player, f)
