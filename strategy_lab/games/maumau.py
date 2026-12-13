"""Mau-Mau: the German shedding game. Match the top card, get rid of your hand.

Rules as played here follow the English Wikipedia article (linked in the
rulebook), with the German article for the "draw even if you could play"
rule:

* 32 cards (7 to Ace in four suits). Everyone gets 5 cards (``hand``: 5 or
  6), the next card starts the discard pile, the rest is the stock.
* On your turn play one card of the same suit or the same rank as the top
  card. If you cannot play (or, with ``free_draw``, do not want to), draw
  one card. You may play that card at once if it fits; otherwise you keep it.
* 7: the next player takes 2 cards, then plays (``stack_sevens``: they may
  answer with a 7 instead, and the penalty grows by 2 per seven).
* 8: the next player misses a turn (``stack_eights``: they may answer with
  an 8 and pass the skip on).
* Jack: goes on any card (``jack_on_jack`` switches off Jack on Jack). You
  then wish a suit, and the next player plays as if the Jack had that suit.
* Ace (``aces``): ``must`` (English source): play one more card at once, or
  draw one card if you cannot (and the turn ends). So an Ace can never be
  your last card. ``may``
  (German source): you may play one more card. ``off``: a plain card.
* The first to play their last card wins (+1), everyone else gets -1.
* An empty stock is refilled from the discard pile (all but the top card),
  shuffled: a chance node whose outcome is a seed, like the first shuffle.

Not modelled: the "Mau" call. It is social (forget it and you draw a
penalty card) and has no decision in it, so the app calls it for you.
Our own rule for a stuck game (nobody can play or draw for a full round):
the fewest cards win. The source does not cover that case.

State and actions
-----------------
A card is an ``int`` 0..31: ``suit * 8 + rank`` with suits clubs, spades,
hearts, diamonds and ranks 7, 8, 9, 10, J, Q, K, A. Card actions are short
strings such as ``"10H"`` or ``"JC"``; the other actions are ``draw``,
``take`` (the 7 penalty), ``keep`` (keep a drawn card), ``wait`` (accept an
8), ``pass`` (nothing to draw), ``stop`` (end the turn after an Ace in the
``may`` variant) and ``wish-H`` (wish a suit after a Jack).
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field

from strategy_lab.core import (
    CHANCE,
    TERMINAL,
    Bot,
    Challenge,
    Model,
    Param,
    Rulebook,
    Trivia,
    avoid,
    pick,
    scene,
)
from strategy_lab.core.game import Action
from strategy_lab.families.cards import CardTable, TableView

SUITS = "CSHD"
SUIT_NAMES = ("clubs", "spades", "hearts", "diamonds")
SUIT_SYMBOLS = ("\N{BLACK CLUB SUIT}", "\N{BLACK SPADE SUIT}", "\N{BLACK HEART SUIT}",
                "\N{BLACK DIAMOND SUIT}")
SUIT_ICONS = ("club", "spade", "heart", "diamond")
RANKS = ("7", "8", "9", "10", "J", "Q", "K", "A")
SEVEN, EIGHT, JACK, ACE = 0, 1, 4, 7

DEAL, SHUFFLE, PLAY, WISH, DRAWN, OVER = "deal", "shuffle", "play", "wish", "drawn", "over"
NON_CARD = ("draw", "take", "keep", "wait", "pass", "stop")
#: Table names of the other seats, clockwise from your left, per player count.
OTHERS = {2: ("Opponent",), 3: ("Left", "Right"), 4: ("Left", "Across", "Right")}


def suit(c: int) -> int:
    return c // 8


def rank(c: int) -> int:
    return c % 8


def code(c: int) -> str:
    """``"10H"``: the action string of a card."""
    return RANKS[rank(c)] + SUITS[suit(c)]


def parse(a: Action) -> int:
    """``"10H"`` -> card id."""
    a = str(a)
    return SUITS.index(a[-1]) * 8 + RANKS.index(a[:-1])


def short(c: int) -> str:
    """``"10" + heart symbol``: a card for labels."""
    return RANKS[rank(c)] + SUIT_SYMBOLS[suit(c)]


def is_card(a: Action) -> bool:
    return isinstance(a, str) and a not in NON_CARD and not a.startswith("wish-")


@dataclass
class MauState:
    hands: list[list[int]]
    #: Face-down stock; the next card drawn is the last one.
    stock: list[int] = field(default_factory=list)
    #: Discard pile; the top card is the last one.
    discard: list[int] = field(default_factory=list)
    #: Seat that acts (also during a reshuffle: whose turn it is).
    turn: int = 0
    phase: str = DEAL
    #: Phase to return to after a reshuffle.
    resume: str = PLAY
    #: Suit wished for the Jack on top (-1: none).
    wish: int = -1
    #: Cards the seat to act must take (active sevens).
    penalty: int = 0
    #: Cards of a 7 penalty still owed after the stock ran dry (dealt by the reshuffle).
    owed: int = 0
    #: The seat to act faces an 8 (stack_eights variant only).
    skip: bool = False
    #: The seat to act just played an Ace and plays again.
    ace: bool = False
    #: The card just drawn (phase DRAWN).
    drawn: int = -1
    #: Passes in a row (nothing to play, nothing to draw).
    passes: int = 0
    winner: int = -1
    #: Per seat a bit mask of suits the seat drew or passed on (public hint).
    lacks: list[int] = field(default_factory=list)
    #: ``(seat, action)`` of the latest decision, for the caption.
    last: tuple | None = None


class MauMau(CardTable):
    id = "maumau"
    name = "Mau-Mau"
    icon = "cards"
    tagline = "Match suit or rank, dodge the sevens, be first to empty your hand."
    chapter = "hidden"
    order = 18
    concepts = ("imperfect-information", "heuristic", "belief", "multi-agent",
                "luck-vs-skill")
    num_players = 3
    perfect_information = False
    stochastic = True
    max_steps = 1500

    family_id = "shedding"
    family_name = "Shedding games"
    family_blurb = ("Get rid of your cards first: every card you play is one less in "
                    "hand, and special cards hurt the player after you.")

    params = {
        "players": Param(3, "Players", "How many players sit at the table.", min=2, max=4),
        "hand": Param(5, "Cards in hand", "Cards dealt to each player (the source names 5 "
                                          "or 6).", choices=(5, 6)),
        "free_draw": Param(True, "Draw by choice",
                           "You may draw instead of playing (German rule). Off: draw only "
                           "when no card fits (English rule)."),
        "stack_sevens": Param(False, "Stack sevens",
                              "Answer a 7 with a 7: the next player takes 4, then 6, 8..."),
        "stack_eights": Param(False, "Pass on eights",
                              "Answer an 8 with an 8: the next player misses the turn "
                              "instead."),
        "jack_on_jack": Param(True, "Jack on Jack",
                              "A Jack may go on a Jack. Off: no Jack on a Jack."),
        "aces": Param("must", "Aces", "must: play one more card or draw. may: you may play "
                                      "one more card. off: a plain card.",
                      choices=("must", "may", "off")),
    }

    rulebook = Rulebook(
        summary="Be the first to get rid of all your cards. Play a card of the same suit "
                "or rank as the top card, or draw.",
        steps=(
            ("Deal", "32 cards, 7 to Ace. Everyone gets 5 cards. The next card starts the "
                     "discard pile, the rest is the stock."),
            ("Play", "On your turn put one card on the pile: same suit or same rank as the "
                     "top card."),
            ("Draw", "If you cannot or will not play, draw one card. If it fits you may play "
                     "it at once, else you keep it."),
            ("Special cards", "7: the next player takes 2 cards, then plays. 8: the next "
                              "player misses a turn. Jack: goes on anything, then you wish "
                              "a suit. Ace: play one more card at once, or draw one "
                              "and stop."),
            ("Win", "The first to play their last card wins. An Ace cannot be your last "
                    "card."),
        ),
        extra=(
            ("Mau", "At a real table you say 'Mau' with one card left and 'Mau-Mau' when "
                    "you finish with a Jack, or you draw a penalty card. The app calls it "
                    "for you, so it is not part of the game here."),
            ("First card", "The card turned up at the start has no effect. A Jack there "
                           "counts as its own suit."),
            ("Empty stock", "The discard pile, all but its top card, is shuffled into a new "
                            "stock. Nothing left to draw: pass."),
            ("Stuck game", "If nobody can play or draw for a full round, the fewest cards "
                           "win. This is our rule: the source does not cover it."),
            ("Variants", "Settings: stack sevens, pass on eights, no Jack on a Jack, Aces "
                         "that only may (or do not) play again, 6 cards in hand, draw only "
                         "when no card fits."),
            ("Score", "Winner +1, every other player -1."),
        ),
        source="https://en.wikipedia.org/wiki/Mau-Mau_(card_game)",
    )

    trivia = Trivia(
        names=(
            ("Mau-Mau", "Germany, Austria and South Tyrol"),
            ("Tschau Sepp", "Switzerland, with 36 cards"),
            ("Neuner", "Austria and Bavaria"),
            ("Pr\N{LATIN SMALL LETTER S WITH CARON}\N{LATIN SMALL LETTER I WITH ACUTE}",
             "Czech Republic: 'raining'"),
            ("Pesten", "Netherlands: 'bullying'"),
            ("Puque", "Portugal"),
        ),
        variants=(
            ("Neuner", "A Joker is added and the Nines are wild cards."),
            ("Pesten", "54 or 55 cards with Jokers. Twos and Jokers make the next player "
                       "draw, and the draws add up."),
            ("Quick", "Several power cards of the same rank go down at once. Sevens add up: "
                      "two per seven played."),
            ("Blind", "Cards go down face down and are named aloud. The next player may "
                      "challenge, and whoever was wrong is penalized."),
        ),
        facts=(
            ("Post-war game", "Mau-Mau surfaced in Germany shortly after the Second World "
                              "War. Its rules were first published in 1958."),
            ("A big family", "It belongs to the shedding games, together with Crazy Eights "
                             "and Uno."),
        ),
        source="https://en.wikipedia.org/wiki/Mau-Mau_(card_game)",
    )

    models = (
        Model("hand", "Your hand and the top card", False,
              state="your cards, the top card (and a wished suit), everyone's hand size",
              size="about 2 x 10^5 hands of 5 times 32 top cards",
              actions="the fitting cards, draw (or take, wait, keep), a suit after a Jack",
              transition="the others play from hands you cannot see, then the stock is "
                         "drawn: from your seat both are random",
              reward="+1 for going out first, -1 otherwise, at the end; gamma = 1",
              note="What a beginner looks at. Not Markov: who drew on which suit tells you "
                   "what they lack, and that is not in the state."),
        Model("belief", "Hand + what the others lack", "approx",
              state="the 'hand' state plus, per player, the suits they drew on and the "
                    "cards already played",
              size="far larger, but every part is visible to you",
              actions="as above",
              transition="the next player's reply depends on a hand you can only estimate "
                         "from their draws",
              reward="+1 / -1 at the end; gamma = 1",
              note="A belief state: the draws are evidence. 'Switch to their gap' plays "
                   "on it."),
        Model("full", "The whole deal", True,
              state="every hand, the stock order and the discard pile",
              size="32! / (stock and pile orders) deals, astronomically many",
              actions="as above",
              transition="deterministic once the shuffle is known",
              reward="+1 / -1 at the end; gamma = 1",
              note="Markov but not observable: no player ever sees it. Planning on it is "
                   "cheating; sampling it from your belief is how search bots play."),
    )

    bots = (
        Bot("randy", "Randy Rookie", "Plays a random fitting card, or draws for no reason.",
            1, icon="dice"),
        Bot("emil", "Eager Emil", "Plays a card whenever one fits. Any card.", 2,
            cards=("no-draw",), icon="fast"),
        Bot("steffi", "Steady Steffi", "Plays her main suit, keeps her Jacks for the end and "
            "wishes her longest suit.", 3,
            cards=("no-draw", "save-jack", "wish-long", "main-suit"), icon="shield"),
        Bot("klara", "Clever Klara", "Steffi's plan plus attacks: sevens and eights at short "
            "hands, Aces with a follow-up, suits the next player lacks.", 4,
            cards=("no-draw", "attack", "double", "save-jack", "switch", "wish-long",
                   "main-suit"), icon="crown"),
    )

    challenges = (
        Challenge("finish", "Play a game to the end", "finish"),
        Challenge("beat-emil", "Beat Eager Emil", "win", 1, bot="emil"),
        Challenge("beat-klara", "Beat Clever Klara", "win", 2, bot="klara"),
        Challenge("stack-steffi", "Build a card stack that wins 38% of 100 games against "
                  "Steady Steffi", "sim", 3, bot="steffi", metric="winrate", value=0.38),
    )

    def __init__(self, **params) -> None:
        super().__init__(**params)
        self.num_players = int(self.p["players"])
        self.others = OTHERS[self.num_players]
        self.hand_size = int(self.p["hand"])
        self.free_draw = bool(self.p["free_draw"])
        self.stack_sevens = bool(self.p["stack_sevens"])
        self.stack_eights = bool(self.p["stack_eights"])
        self.jack_on_jack = bool(self.p["jack_on_jack"])
        self.aces = self.p["aces"]

    # ------------------------------------------------------------------ rules
    def initial_state(self) -> MauState:
        n = self.num_players
        return MauState(hands=[[] for _ in range(n)], lacks=[0] * n)

    def copy_state(self, s: MauState) -> MauState:
        new = object.__new__(MauState)
        new.__dict__ = dict(s.__dict__)
        new.hands = [h[:] for h in s.hands]
        new.stock = s.stock[:]
        new.discard = s.discard[:]
        new.lacks = s.lacks[:]
        return new

    def current_player(self, s: MauState) -> int:
        if s.phase in (DEAL, SHUFFLE):
            return CHANCE
        if s.phase == OVER:
            return TERMINAL
        return s.turn

    def is_terminal(self, s: MauState) -> bool:
        return s.phase == OVER

    def sample_chance(self, s: MauState, rng) -> Action:
        """A full shuffle: the outcome is a seed for ``random.Random``."""
        return rng.randrange(1 << 31)

    def top(self, s: MauState) -> int:
        return s.discard[-1] if s.discard else -1

    def target_suit(self, s: MauState) -> int:
        """The suit a card must match: the wish on a Jack, else the top card's suit."""
        top = self.top(s)
        if top < 0:
            return -1
        return s.wish if rank(top) == JACK and s.wish >= 0 else suit(top)

    def fits(self, s: MauState, c: int) -> bool:
        """May card ``c`` go on the pile now (ignoring sevens and eights to answer)?"""
        top = self.top(s)
        if rank(c) == JACK:
            return self.jack_on_jack or rank(top) != JACK
        if rank(top) == JACK and s.wish >= 0:
            return suit(c) == s.wish
        return suit(c) == suit(top) or rank(c) == rank(top)

    def playable(self, s: MauState, seat: int) -> list[int]:
        return [c for c in s.hands[seat] if self.fits(s, c)]

    def legal_actions(self, s: MauState) -> list[Action]:
        hand = s.hands[s.turn]
        if s.phase == WISH:
            return [f"wish-{x}" for x in SUITS]
        if s.phase == DRAWN:
            return [code(s.drawn), "keep"]
        if s.penalty:
            sevens = [code(c) for c in hand if rank(c) == SEVEN] if self.stack_sevens else []
            return sevens + ["take"]
        if s.skip:
            return [code(c) for c in hand if rank(c) == EIGHT] + ["wait"]
        cards = [code(c) for c in self.playable(s, s.turn)]
        get = "draw" if s.stock else "pass"
        if s.ace:
            if self.aces == "may":
                return cards + ["stop"]
            return cards or [get]
        if not cards:
            return [get]
        if self.free_draw and get == "draw":
            return cards + [get]
        return cards

    def move(self, s: MauState, a: Action) -> None:
        if s.phase == DEAL:
            self._deal(s, int(a))
        elif s.phase == SHUFFLE:
            self._reshuffle(s, int(a))
        else:
            self._decide(s, a)
        self._settle(s)

    def _deal(self, s: MauState, seed: int) -> None:
        deck = list(range(32))
        random.Random(seed).shuffle(deck)
        for _ in range(self.hand_size):
            for seat in range(self.num_players):
                s.hands[seat].append(deck.pop())
        s.discard = [deck.pop()]
        s.stock = deck
        s.phase = PLAY
        s.turn = 0

    def _reshuffle(self, s: MauState, seed: int) -> None:
        rest = s.discard[:-1]
        random.Random(seed).shuffle(rest)
        s.stock = rest + s.stock
        s.discard = s.discard[-1:]
        s.phase = s.resume
        if s.owed:
            self._give(s, s.turn, s.owed)
            s.owed = 0

    def _give(self, s: MauState, seat: int, k: int) -> int:
        """Move up to ``k`` stock cards into ``seat``'s hand. Returns how many."""
        k = min(k, len(s.stock))
        for _ in range(k):
            s.hands[seat].append(s.stock.pop())
        return k

    def _settle(self, s: MauState) -> None:
        """An empty stock is refilled at once (a chance node), if the pile allows."""
        if s.phase != OVER and not s.stock and len(s.discard) > 1:
            s.resume, s.phase = s.phase, SHUFFLE

    def _next(self, s: MauState, step: int = 1) -> None:
        s.turn = (s.turn + step) % self.num_players
        s.phase = PLAY

    def _decide(self, s: MauState, a: Action) -> None:
        p = s.turn
        s.last = (p, a)
        if a != "pass":
            s.passes = 0
        if isinstance(a, str) and a.startswith("wish-"):
            s.wish = SUITS.index(a[-1])
            self._next(s)
        elif a == "draw":
            s.lacks[p] |= 1 << self.target_suit(s)
            c = s.stock.pop()
            s.hands[p].append(c)
            if s.ace:                      # could not follow the Ace: the turn ends
                s.ace = False
                self._next(s)
            elif self.fits(s, c):
                s.drawn, s.phase = c, DRAWN
            else:
                self._next(s)
        elif a == "keep":
            s.drawn = -1
            self._next(s)
        elif a == "take":
            got = self._give(s, p, s.penalty)
            s.owed = s.penalty - got if len(s.discard) > 1 else 0
            s.penalty = 0
        elif a == "wait":
            s.skip = False
            self._next(s)
        elif a == "stop":
            s.ace = False
            self._next(s)
        elif a == "pass":
            s.lacks[p] |= 1 << self.target_suit(s)
            s.ace = False
            s.passes += 1
            if s.passes >= self.num_players:
                s.phase = OVER
            else:
                self._next(s)
        else:
            self._play(s, p, parse(a))

    def _play(self, s: MauState, p: int, c: int) -> None:
        s.hands[p].remove(c)
        s.discard.append(c)
        s.lacks[p] &= ~(1 << suit(c))
        s.wish, s.ace, s.skip, s.drawn = -1, False, False, -1
        r = rank(c)
        if not s.hands[p] and not (r == ACE and self.aces == "must"):
            s.winner, s.phase = p, OVER
            return
        if r == JACK:
            s.phase = WISH
        elif r == ACE and self.aces != "off":
            s.ace, s.phase = True, PLAY
        elif r == SEVEN:
            s.penalty += 2
            self._next(s)
        elif r == EIGHT:
            if self.stack_eights:
                self._next(s)
                s.skip = True
            else:
                self._next(s, 2)
        else:
            self._next(s)

    def returns(self, s: MauState) -> list[float]:
        n = self.num_players
        if s.winner >= 0:
            return [1.0 if i == s.winner else -1.0 for i in range(n)]
        sizes = [len(h) for h in s.hands]
        low = min(sizes)
        tops = [i for i in range(n) if sizes[i] == low]
        if len(tops) == 1:
            return [1.0 if i == tops[0] else -1.0 for i in range(n)]
        return [0.0 if i in tops else -1.0 for i in range(n)]

    def timeout_returns(self, s: MauState) -> list[float]:
        return self.returns(s)

    # ------------------------------------------------------------ hidden info
    def observation(self, s: MauState, player: int) -> str:
        own = ",".join(code(c) for c in sorted(s.hands[player]))
        drawn = code(s.drawn) if s.phase == DRAWN and s.turn == player else ""
        top = code(self.top(s)) if s.discard else "-"
        sizes = ",".join(str(len(h)) for h in s.hands)
        return (f"p{player}|hand:{own}|top:{top}|wish:{s.wish}|sizes:{sizes}|"
                f"stock:{len(s.stock)}|pile:{len(s.discard)}|{s.phase}|turn:{s.turn}|"
                f"pen:{s.penalty}|skip:{int(s.skip)}|ace:{int(s.ace)}|drawn:{drawn}|"
                f"lacks:{s.lacks}")

    def privacy(self, s: MauState, a: Action, player: int):
        if player == CHANCE:
            return ()                      # the seed would tell every card
        if a in ("draw", "take"):
            return (player,)
        return None

    def describe_hidden(self, s: MauState, a: Action, player: int) -> str:
        if player == CHANCE:
            return "shuffles and deals" if s.phase == DEAL else "shuffles the pile into a new stock"
        if a == "take":
            return f"takes {min(s.penalty, len(s.stock))} cards"
        return "draws a card"

    # ----------------------------------------------------------- presentation
    def action_label(self, s: MauState, a: Action) -> str:
        if s.phase in (DEAL, SHUFFLE):
            return "deal" if s.phase == DEAL else "reshuffle"
        if isinstance(a, str) and a.startswith("wish-"):
            return "Wish " + SUIT_SYMBOLS[SUITS.index(a[-1])]
        if a == "take":
            return f"Take {s.penalty}"
        if a in NON_CARD:
            return {"draw": "Draw", "keep": "Keep", "wait": "Wait", "pass": "Pass",
                    "stop": "End turn"}[a]
        return short(parse(a))

    def describe_chance(self, s: MauState, a: Action) -> str:
        if s.phase == DEAL:
            return f"shuffles (seed {a}) and deals {self.hand_size} cards each"
        return f"shuffles the pile into a new stock (seed {a})"

    def describe(self, s: MauState, a: Action, player: int) -> str:
        if a == "draw":
            return f"draws {short(s.stock[-1])}"
        if a == "take":
            got = [short(c) for c in s.stock[::-1][:s.penalty]]
            return f"takes {s.penalty}: {' '.join(got)}"
        if isinstance(a, str) and a.startswith("wish-"):
            return f"wishes {SUIT_NAMES[SUITS.index(a[-1])]}"
        if a in NON_CARD:
            return {"keep": "keeps the card", "wait": "misses the turn", "pass": "passes",
                    "stop": "ends the turn"}[a]
        c = parse(a)
        what = {SEVEN: ": next takes 2", EIGHT: ": next is skipped", JACK: "",
                ACE: "" if self.aces == "off" else ": plays again"}.get(rank(c), "")
        if rank(c) == EIGHT and self.stack_eights:
            what = ": next waits or answers"
        return f"plays {short(c)}{what}"

    def status(self, s: MauState, viewer: int | None) -> str:
        if s.phase == OVER:
            if s.winner < 0:
                return "Stuck: fewest cards win"
            if viewer is None:
                return f"{self.seat_label(s.winner)} wins"
            return "You win" if s.winner == viewer else "You lose"
        if s.phase in (DEAL, SHUFFLE):
            return "Shuffling"
        if s.turn == viewer:
            return "Wish a suit" if s.phase == WISH else "Your turn"
        return ""

    @staticmethod
    def card_entry(c: int, action: Action | None = None) -> dict:
        return scene.playing_card(RANKS[rank(c)], SUITS[suit(c)], action=action)

    @staticmethod
    def hand_order(hand: list[int]) -> list[int]:
        return sorted(hand, key=lambda c: (suit(c), rank(c)))

    def _controls(self, s: MauState, legal: set) -> dict:
        """One fixed row: the non-card action, then the four suits to wish."""
        word = next((a for a in legal if a in NON_CARD), None)
        if word is not None:
            first = scene.cell(self.action_label(s, word), action=word)
        else:
            first = scene.cell(tone="muted")
        cells = [first]
        for i, x in enumerate(SUITS):
            a = f"wish-{x}"
            on = s.wish == i and bool(s.discard) and rank(self.top(s)) == JACK
            cells.append(scene.cell(icon=SUIT_ICONS[i], action=a if a in legal else None,
                                    tone="last" if on else ("" if a in legal else "muted")))
        return scene.grid(1, 5, cells, style="tiles")

    def table_view(self, s: MauState, seat: int, spectating: bool) -> TableView:
        live = s.phase not in (DEAL, SHUFFLE, OVER)
        legal = set(self.legal_actions(s)) if live and s.turn == seat and not spectating else set()
        hand = [self.card_entry(c, code(c) if code(c) in legal else None)
                for c in self.hand_order(s.hands[seat])]
        center = []
        if s.discard:
            center = [scene.playing_card("", "", faceup=False), self.card_entry(self.top(s))]
        badges = []
        for i, h in enumerate(s.hands):
            tags = []
            if s.winner == i:
                tags.append("Mau-Mau" if s.discard and rank(self.top(s)) == JACK else "out")
            elif len(h) == 1 and s.phase != OVER:
                tags.append("Mau")
            if live and i == s.turn and s.penalty:
                tags.append(f"+{s.penalty}")
            if live and i == s.turn and s.skip:
                tags.append("skip?")
            badges.append(tags)
        caption = f"Stock {len(s.stock)}"
        if s.discard and rank(self.top(s)) == JACK and s.wish >= 0:
            caption += f", wish {SUIT_SYMBOLS[s.wish]}"
        if s.penalty:
            caption += f", take {s.penalty}"
        return TableView(hand=hand, hand_sizes=[len(h) for h in s.hands], center=center,
                         to_act=self.to_act(s), badges=badges, caption=caption,
                         extra_parts=[self._controls(s, legal)])

    def all_hands(self, s: MauState) -> list[list[dict]]:
        return [[self.card_entry(c) for c in self.hand_order(h)] for h in s.hands]

    def scene(self, s: MauState, viewer: int | None) -> dict:
        out = super().scene(s, viewer)
        names = self.table_names(viewer)
        live = s.phase not in (DEAL, SHUFFLE, OVER)
        out["players"] = [scene.player(names[i], score=len(h), sub="cards",
                                       active=live and i == s.turn, owner=i)
                          for i, h in enumerate(s.hands)]
        return out

    # ------------------------------------------------------------- rule cards
    def _next_seat(self, player: int) -> int:
        return (player + 1) % self.num_players

    def _suit_counts(self, s: MauState, player: int) -> list[int]:
        """Cards per suit in ``player``'s hand, Jacks not counted (they go anywhere)."""
        counts = [0, 0, 0, 0]
        for c in s.hands[player]:
            if rank(c) != JACK:
                counts[suit(c)] += 1
        return counts

    @staticmethod
    def _cards(candidates) -> list[int]:
        return [parse(a) for a in candidates if is_card(a)]

    @avoid("no-draw", "Play, never draw",
           "If a card fits, play it: do not draw, take, wait or keep instead.", "hand")
    def card_no_draw(self, s, action, player):
        return action in NON_CARD and any(is_card(a) for a in self.legal_actions(s))

    @avoid("save-jack", "Save the Jack",
           "Keep your Jacks while another card fits. A Jack fits on anything later.",
           "shield")
    def card_save_jack(self, s, action, player):
        if not is_card(action) or rank(parse(action)) != JACK or s.phase == DRAWN:
            return False
        return any(rank(c) != JACK for c in self.playable(s, player))

    @pick("wish-long", "Wish your longest suit",
          "After a Jack, wish the suit you hold the most cards of.", "target")
    def card_wish_long(self, s, candidates, player, rng):
        if s.phase != WISH:
            return None
        counts = self._suit_counts(s, player)
        best = max(range(4), key=lambda i: (counts[i], -i))
        return f"wish-{SUITS[best]}"

    @pick("main-suit", "Play your main suit",
          "Play a card of the suit you hold the most of, so the pile stays on your suit.",
          "layers")
    def card_main_suit(self, s, candidates, player, rng):
        cards = self._cards(candidates)
        if not cards or s.phase == WISH:
            return None
        counts = self._suit_counts(s, player)
        best = max(cards, key=lambda c: (rank(c) != JACK, counts[suit(c)], -rank(c)))
        return code(best)

    @pick("attack", "Attack the short hand",
          "When the next player has 2 cards or fewer, hit them with a 7 or an 8.", "sword")
    def card_attack(self, s, candidates, player, rng):
        if len(s.hands[self._next_seat(player)]) > 2:
            return None
        hits = [c for c in self._cards(candidates) if rank(c) in (SEVEN, EIGHT)]
        return code(min(hits, key=lambda c: (rank(c), c))) if hits else None

    @pick("double", "Ace with a follow-up",
          "Play an Ace when you hold a card to put on it: two cards gone in one turn.",
          "fast")
    def card_double(self, s, candidates, player, rng):
        if self.aces == "off":
            return None
        hand = s.hands[player]
        for c in self._cards(candidates):
            if rank(c) != ACE:
                continue
            rest = [x for x in hand if x != c]
            if any(suit(x) == suit(c) or rank(x) in (ACE, JACK) for x in rest):
                return code(c)
        return None

    @pick("switch", "Switch to their gap",
          "Turn the pile to a suit the next player just drew on: they probably lack it.",
          "shuffle")
    def card_switch(self, s, candidates, player, rng):
        gaps = s.lacks[self._next_seat(player)]
        if not gaps:
            return None
        if s.phase == WISH:
            counts = self._suit_counts(s, player)
            held = [i for i in range(4) if gaps >> i & 1 and counts[i]]
            return f"wish-{SUITS[max(held, key=lambda i: counts[i])]}" if held else None
        now = self.target_suit(s)
        hits = [c for c in self._cards(candidates)
                if rank(c) != JACK and suit(c) != now and gaps >> suit(c) & 1]
        return code(hits[0]) if hits else None
