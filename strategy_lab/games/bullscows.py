"""Bulls and Cows: crack a secret code from counts of bulls and cows.

The traditional pencil-and-paper digit game, following
https://en.wikipedia.org/wiki/Bulls_and_cows: a secret of four different
digits; every guess is answered with the number of *bulls* (right digit,
right place) and *cows* (right digit, wrong place).

Design notes
------------
* Every seat gets its own secret, drawn by a chance node: the outcome is an
  index into the sorted list of all codes (5040 for four different digits
  out of ten). The draw is private to nobody (``privacy`` returns ``()``):
  no seat ever sees a secret until the game is over.
* Two players race: each cracks their *own* secret, in alternating turns.
  When one cracks it, the round still finishes, so both had the same number
  of guesses. Fewer guesses wins, equal is a draw. After ``cap`` rounds
  without a crack the game is a draw. One player: the return is minus the
  number of guesses (``-(cap + 1)`` if the cap runs out).
* A guess is typed digit by digit: an action is one digit (``int``). The
  legal digits are those still allowed in the partial entry. The full entry
  is scored at once and the turn passes. There is no delete key: the app has
  undo.
* Bots reason with the set of codes still consistent with their answers
  (a *belief*, cached per answer history). The information card picks the
  guess whose answers split that set most evenly (highest entropy), from a
  sample of guesses, cached per answer history and typed prefix so the
  digits of one guess stay coherent.
"""

from __future__ import annotations

import itertools
import math
import random
from collections import Counter
from dataclasses import dataclass, field
from functools import lru_cache

from strategy_lab.core import (CHANCE, Bot, Challenge, Game, Model, Param, Rulebook, Trivia,
                               avoid, pick, scene)
from strategy_lab.core.game import Action

#: Guesses the information card scores per decision ...
INFO_GUESSES = 80
#: ... each against at most this many codes still possible.
INFO_TARGETS = 600

Code = tuple[int, ...]
History = tuple[tuple[Code, int], ...]


@lru_cache(maxsize=16)
def code_list(symbols: int, length: int, repeats: bool) -> tuple[Code, ...]:
    """Every code in sorted order: the chance outcome ``i`` is ``code_list(...)[i]``."""
    digits = range(symbols)
    if repeats:
        return tuple(itertools.product(digits, repeat=length))
    return tuple(itertools.permutations(digits, length))


def score(guess: Code, secret: Code) -> tuple[int, int]:
    """``(bulls, cows)``: right digit in the right place, right digit in the wrong place."""
    bulls = sum(1 for a, b in zip(guess, secret) if a == b)
    common = sum(min(guess.count(d), secret.count(d)) for d in set(guess))
    return bulls, common - bulls


def _answer(guess: Code, secret: Code) -> int:
    """``bulls * 10 + cows`` as one int (fast path for distinct digits).

    With distinct digits, cows = shared digits - bulls, so the sum is
    ``bulls * 9 + shared digits``.
    """
    bulls = sum(1 for a, b in zip(guess, secret) if a == b)
    return bulls * 9 + len(set(guess).intersection(secret))


def _answer_any(guess: Code, secret: Code) -> int:
    b, c = score(guess, secret)
    return b * 10 + c


def _fb(repeats: bool):
    return _answer_any if repeats else _answer


@lru_cache(maxsize=512)
def consistent(symbols: int, length: int, repeats: bool, history: History) -> tuple[Code, ...]:
    """Codes that give the same answers to every guess in ``history`` (the belief)."""
    if not history:
        return code_list(symbols, length, repeats)
    prev = consistent(symbols, length, repeats, history[:-1])
    guess, ans = history[-1]
    fb = _fb(repeats)
    return tuple(c for c in prev if fb(guess, c) == ans)


@lru_cache(maxsize=512)
def slot_digits(symbols: int, length: int, repeats: bool,
                history: History) -> tuple[frozenset, ...]:
    """For each slot, the digits some possible secret has there."""
    cands = consistent(symbols, length, repeats, history)
    return tuple(frozenset(c[i] for c in cands) for i in range(length))


@lru_cache(maxsize=1024)
def best_guess(symbols: int, length: int, repeats: bool, history: History,
               prefix: Code) -> Code | None:
    """The sampled guess starting with ``prefix`` whose answers split the possible
    secrets most evenly (highest entropy); a possible secret wins ties."""
    k = len(prefix)
    if k:
        parent = best_guess(symbols, length, repeats, history, prefix[:-1])
        if parent is not None and parent[:k] == prefix:
            return parent                      # keep typing the guess chosen before
    cands = consistent(symbols, length, repeats, history)
    if not cands:
        return None
    rng = random.Random(f"{symbols}:{length}:{repeats}:{history}:{prefix}")
    half = INFO_GUESSES // 2
    mine = [c for c in cands if c[:k] == prefix]
    pool = mine if len(mine) <= half else rng.sample(mine, half)
    others = [c for c in code_list(symbols, length, repeats) if c[:k] == prefix]
    pool = pool + rng.sample(others, min(len(others), INFO_GUESSES - len(pool)))
    if not pool:
        return None
    targets = cands if len(cands) <= INFO_TARGETS else rng.sample(cands, INFO_TARGETS)
    possible = set(cands)
    fb = _fb(repeats)
    n = len(targets)
    best, best_val = None, -1.0
    for g in pool:
        counts = Counter(fb(g, t) for t in targets)
        h = -sum(m / n * math.log2(m / n) for m in counts.values())
        val = h + (1.0 / len(cands) if g in possible else 0.0)
        if val > best_val + 1e-12:
            best, best_val = g, val
    return best


@dataclass
class BullsState:
    """Secrets (code index per seat, -1 = not drawn), guesses with answers, the typed entry."""

    secrets: list[int]
    guesses: list[list[tuple[Code, int, int]]]
    entry: list[int] = field(default_factory=list)
    turn: int = 0
    solved: list[int] = field(default_factory=list)
    over: bool = False


class BullsAndCows(Game):
    id = "bullscows"
    name = "Bulls and Cows"
    icon = "search"
    tagline = "Crack a secret number from bulls and cows. Every answer shrinks the haystack."
    chapter = "hidden"
    order = 5
    concepts = ("entropy", "information-set", "belief", "policy")
    perfect_information = False
    stochastic = True
    max_steps = 400

    params = {
        "players": Param(2, "Players", "2: race to crack your own secret first. 1: crack it "
                                       "in as few guesses as you can.", min=1, max=2),
        "length": Param(4, "Digits", "How many digits the secret has.", min=3, max=5),
        "symbols": Param(10, "Digit range", "Digits 0 to n-1 may appear (10: all digits).",
                         min=6, max=10),
        "repeats": Param(False, "Repeats", "Allow a digit more than once in the secret and "
                                           "in guesses."),
        "cap": Param(10, "Guess limit", "The game ends after this many guesses each.",
                     min=5, max=20),
    }

    rulebook = Rulebook(
        summary="A secret number of four different digits hides behind every seat. Guess "
                "it. Each guess is answered with bulls and cows.",
        steps=(
            ("The secret", "Each player gets a secret of 4 different digits, like 4271. "
                           "Nobody sees it, not even its owner."),
            ("A guess", "Type 4 different digits. When the last one is in, the guess is "
                        "scored."),
            ("Bulls and cows", "A bull is a right digit in the right place. A cow is a right "
                               "digit in the wrong place. Secret 4271, guess 1234: 1 bull "
                               "(the 2), 2 cows (the 4 and the 1)."),
            ("Winning", "Players take turns, each cracking their own secret. The round is "
                        "finished, so both had the same number of guesses. Fewer guesses "
                        "win, equal is a draw."),
        ),
        extra=(
            ("Guess limit", "After 10 guesses each without a crack, the game is a draw. "
                            "Alone, every guess costs a point."),
            ("Variants", "Play with 3 to 5 digits, fewer different digits, or allow repeats."),
            ("No delete key", "Typed a wrong digit? Use undo."),
        ),
        source="https://en.wikipedia.org/wiki/Bulls_and_cows",
    )

    trivia = Trivia(
        names=(
            ("Cows and bulls", "English"),
            ("Pigs and bulls", "English"),
            ("MOO", "early computer versions"),
            ("1A2B", "Chinese; some versions write A for bulls and B for cows"),
        ),
        variants=(
            ("Words", "Letters instead of digits: the secret must spell a five-letter word."),
            ("Teams", "Two teams discuss their strategy before each guess."),
            ("More digits", "Usually four digits, but any number works."),
        ),
        facts=(
            ("MOO", "Frank King wrote the first known computer version at the Cambridge "
                    "Computer Laboratory before the summer of 1970. It became so popular "
                    "that the administrators had to keep it from clogging the system."),
            ("Seven guesses", "Any four-digit secret can be cracked within seven turns. The "
                              "average with perfect play is 26274/5040, about 5.21 turns."),
            ("Older than the box", "Bulls and cows predates its commercial board game "
                                   "version."),
        ),
        source="https://en.wikipedia.org/wiki/Bulls_and_cows",
    )

    models = (
        Model("history", "Your guesses and answers", True,
              state="every guess you made with its bulls and cows, plus the digits typed so "
                    "far: your information set",
              size="5040 first guesses, then branching by 14 possible answers per guess",
              actions="type one allowed digit (10 at the start of a guess)",
              transition="the answer to a full guess comes from the hidden secret, so from "
                         "your seat it is random",
              reward="two players: +1 for fewer guesses, 0 equal, -1 more; alone: -1 per "
                     "guess; gamma = 1",
              note="Complete: nothing else you know matters. But many histories mean the "
                   "same thing."),
        Model("belief", "Codes still possible (belief)", True,
              state="the set of secrets that fit every answer so far, all equally likely",
              size="subsets of the 5040 codes: about 1260 remain after one answer, 50 to "
                   "300 after two",
              actions="type one allowed digit",
              transition="a guess splits the set by its answers; the answer you get picks "
                         "one part, with probability equal to its share",
              reward="as above",
              note="The belief state: it forgets the order of the guesses but keeps all "
                   "that matters. The information card measures its entropy."),
        Model("count", "How many codes remain", False,
              state="only the number of secrets still possible (log2 of it is the entropy "
                    "left in bits)",
              size="at most 5040 values",
              actions="type one allowed digit",
              transition="not decided by the count: which codes remain decides what a good "
                         "guess is",
              reward="as above",
              note="12.3 bits at the start; each answer removes some. A great progress bar "
                   "and a poor state."),
    )

    bots = (
        Bot("randy", "Randy Rookie", "Types random digits.", 1, icon="dice"),
        Bot("fritz", "Fresh Fritz", "Tries digits he has not tried yet and skips digits "
            "the answers ruled out. No plan beyond that.", 2, cards=("dead", "fresh"),
            icon="footprints"),
        Bot("lotte", "Logical Lotte", "Only guesses codes that could still be the secret.",
            3, cards=("consistent",), icon="check"),
        Bot("emmy", "Entropy Emmy", "Picks the guess whose answers split the possible "
            "secrets most evenly.", 4, cards=("info", "consistent"), icon="brain"),
    )

    challenges = (
        Challenge("finish", "Play a game to the end", "finish"),
        Challenge("beat-fritz", "Beat Fresh Fritz", "win", 1, bot="fritz"),
        Challenge("beat-lotte", "Beat Logical Lotte", "win", 2, bot="lotte"),
        Challenge("beat-emmy", "Beat Entropy Emmy", "win", 3, bot="emmy"),
        Challenge("stack-fritz", "Build a card stack that beats Fresh Fritz in 60% of 100 "
                  "games", "sim", 3, bot="fritz", metric="winrate", value=0.6),
    )

    def __init__(self, **params) -> None:
        super().__init__(**params)
        self.num_players = int(self.p["players"])
        self.length = int(self.p["length"])
        self.symbols = int(self.p["symbols"])
        self.repeats = bool(self.p["repeats"])
        self.cap = int(self.p["cap"])
        self.codes = code_list(self.symbols, self.length, self.repeats)

    # ------------------------------------------------------------------ rules
    def initial_state(self) -> BullsState:
        n = self.num_players
        return BullsState([-1] * n, [[] for _ in range(n)], solved=[0] * n)

    def copy_state(self, s: BullsState) -> BullsState:
        return BullsState(s.secrets[:], [g[:] for g in s.guesses], s.entry[:], s.turn,
                          s.solved[:], s.over)

    def current_player(self, s: BullsState) -> int:
        if -1 in s.secrets:
            return CHANCE
        return s.turn

    def chance_outcomes(self, s: BullsState) -> list[tuple[Action, float]]:
        p = 1.0 / len(self.codes)
        return [(i, p) for i in range(len(self.codes))]

    def legal_actions(self, s: BullsState) -> list[Action]:
        if self.repeats:
            return list(range(self.symbols))
        return [d for d in range(self.symbols) if d not in s.entry]

    def move(self, s: BullsState, a: Action) -> None:
        if -1 in s.secrets:
            s.secrets[s.secrets.index(-1)] = int(a)
            return
        s.entry.append(int(a))
        if len(s.entry) < self.length:
            return
        guess = tuple(s.entry)
        s.entry = []
        seat = s.turn
        bulls, cows = score(guess, self.codes[s.secrets[seat]])
        s.guesses[seat].append((guess, bulls, cows))
        if bulls == self.length:
            s.solved[seat] = len(s.guesses[seat])
        if seat + 1 < self.num_players:
            s.turn = seat + 1                  # the round goes on
            return
        rounds = len(s.guesses[0])
        if any(s.solved) or rounds >= self.cap:
            s.over = True
        s.turn = 0

    def is_terminal(self, s: BullsState) -> bool:
        return s.over

    def returns(self, s: BullsState) -> list[float]:
        if self.num_players == 1:
            return [-float(s.solved[0] or self.cap + 1)]
        a, b = (x or math.inf for x in s.solved)
        if a == b:
            return [0.0, 0.0]
        return [1.0, -1.0] if a < b else [-1.0, 1.0]

    def key(self, s: BullsState) -> str:
        return repr((s.secrets, s.guesses, s.entry, s.turn, s.over))

    # ------------------------------------------------------------ hidden info
    def observation(self, s: BullsState, player: int) -> str:
        """Everything public: all guesses and answers and the typed digits. No secret."""
        rows = ["|".join(f"{''.join(map(str, g))}:{b}B{c}C" for g, b, c in guesses)
                for guesses in s.guesses]
        typed = "".join(map(str, s.entry))
        return f"seat {player}; turn {s.turn}; typed {typed or '-'}; " + "; ".join(
            f"seat {i}: {r or '-'}" for i, r in enumerate(rows))

    def privacy(self, s, a, player):
        return () if player == CHANCE else None

    def describe_hidden(self, s, a, player) -> str:
        return self.describe_chance(s, a) if player == CHANCE else "makes a hidden move"

    def history(self, s: BullsState, seat: int) -> History:
        """A seat's guesses with their answers, the cache key of the bots."""
        return tuple((g, b * 10 + c) for g, b, c in s.guesses[seat])

    def belief(self, s: BullsState, seat: int) -> tuple[Code, ...]:
        return consistent(self.symbols, self.length, self.repeats, self.history(s, seat))

    # ------------------------------------------------------------- rule cards
    @pick("consistent", "Stay consistent",
          "Type a digit so your guess can still be the secret: it fits every answer so far.",
          "check")
    def card_consistent(self, s, candidates, player, rng):
        k = len(s.entry)
        prefix = tuple(s.entry)
        allowed = set(candidates)
        fits = [c for c in self.belief(s, player) if c[:k] == prefix and c[k] in allowed]
        return rng.choice(fits)[k] if fits else None

    @pick("fresh", "Fresh digits", "Prefer a digit you have never tried in any guess.",
          "sparkle")
    def card_fresh(self, s, candidates, player, rng):
        tried = {d for g, _, _ in s.guesses[player] for d in g}
        new = [d for d in candidates if d not in tried]
        return rng.choice(new) if new else None

    @avoid("dead", "Skip dead digits",
           "Never type a digit the answers already ruled out for this place.", "barrier")
    def card_dead(self, s, a, player):
        slots = slot_digits(self.symbols, self.length, self.repeats, self.history(s, player))
        return a not in slots[len(s.entry)]

    @pick("info", "Max information",
          "Type the guess whose answers split the codes still possible most evenly: "
          "whatever the answer, it rules out the most.", "lightbulb")
    def card_info(self, s, candidates, player, rng):
        g = best_guess(self.symbols, self.length, self.repeats, self.history(s, player),
                       tuple(s.entry))
        if g is None:
            return None
        d = g[len(s.entry)]
        return d if d in candidates else None

    # ----------------------------------------------------------- presentation
    def code_text(self, code) -> str:
        return "".join(str(d) for d in code)

    def action_label(self, s, a) -> str:
        if self.current_player(s) == CHANCE:
            return "secret"                    # never show the drawn code
        return str(a)

    def describe_chance(self, s, a) -> str:
        seat = s.secrets.index(-1)
        return f"draws a secret code for {self.seat_label(seat)}"

    def describe(self, s, a, player) -> str:
        entry = s.entry + [int(a)]
        if len(entry) < self.length:
            return f"types {a}"
        bulls, cows = score(tuple(entry), self.codes[s.secrets[player]])
        return f"guesses {self.code_text(entry)}: {bulls}B {cows}C"

    def status(self, s: BullsState, viewer: int | None) -> str:
        if not s.over:
            return ""
        if self.num_players == 1:
            n = s.solved[0]
            return f"Cracked in {n}" if n else "Not cracked"
        r = self.returns(s)
        if r[0] == 0:
            return "Draw"
        w = 0 if r[0] > 0 else 1
        if viewer is None:
            return f"{self.seat_label(w)} wins"
        return "You win" if w == viewer else "You lose"

    def scene(self, s: BullsState, viewer: int | None) -> dict:
        live = not s.over and -1 not in s.secrets
        legal = set(self.legal_actions(s)) if live else set()
        boards = []
        for seat in range(self.num_players):
            secret = None
            if s.over and s.secrets[seat] >= 0:
                secret = list(self.codes[s.secrets[seat]])
            boards.append({
                "seat": seat,
                "guesses": [{"code": list(g), "bulls": b, "cows": c}
                            for g, b, c in s.guesses[seat]],
                "entry": list(s.entry) if live and s.turn == seat else [],
                "active": live and s.turn == seat,
                "solved": bool(s.solved[seat]),
                "secret": secret,
            })
        keys = [{"digit": d, "action": d if d in legal else None} for d in range(self.symbols)]
        part = scene.custom("codebreak", length=self.length, cap=self.cap, boards=boards,
                            keys=keys, live=live)

        def sub(seat):
            if s.solved[seat]:
                return f"cracked in {s.solved[seat]}"
            return "guess" if len(s.guesses[seat]) == 1 else "guesses"

        players = [scene.player("You" if seat == viewer else self.seat_label(seat),
                                score=len(s.guesses[seat]), sub=sub(seat),
                                active=live and s.turn == seat, owner=seat)
                   for seat in range(self.num_players)]
        return scene.scene([part], players=players, status=self.status(s, viewer))
