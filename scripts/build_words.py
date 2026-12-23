"""Build the dictionaries of Kritzel, the word game: ``web/assets/words-<lang>.bin``.

::

    python scripts/build_words.py            # both languages
    python scripts/build_words.py --stats    # letter counts, to balance the bag

Sources (downloaded once into ``.cache/words``):

* German: https://github.com/enz/german-wordlist, public domain (CC0 1.0)
* English: ENABLE, public domain, from https://github.com/dolph/dictionary
* how common a word is: counted in the example sentences of https://tatoeba.org,
  CC BY 2.0 FR. Only "seen often, seen, not seen" ends up in the files.

A file is a word graph (DAWG) of 32-bit little-endian edges. A node is a run of
edges, given by the index of its first one; the root is at 1 (0 means "no
child"). One edge:

    bits 0-4   letter, A = 1 ... Z = 26, Ä = 27, Ö = 28, Ü = 29
    bit  5     a word ends here
    bit  6     last edge of its node
    bits 7-8   how common the word is: 1 in the dictionary, 2 known, 3 everyday;
               0 a valid word that no computer lays (scripts/quiet_words.txt)
    bits 9-31  index of the child node
"""

from __future__ import annotations

import argparse
import bz2
import re
import struct
import urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / "words"
OUT = ROOT / "web" / "assets"
QUIET = ROOT / "scripts" / "quiet_words.txt"
LONGEST = 11            # the board is 11 wide
ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ"
CODE = {c: i + 1 for i, c in enumerate(ALPHABET)}

RAW = "https://raw.githubusercontent.com"
TATOEBA = "https://downloads.tatoeba.org/exports/per_language"
SOURCES = {
    "de": (f"{RAW}/enz/german-wordlist/main/words", f"{TATOEBA}/deu/deu_sentences.tsv.bz2"),
    "en": (f"{RAW}/dolph/dictionary/master/enable1.txt", f"{TATOEBA}/eng/eng_sentences.tsv.bz2"),
}
#: Seen this often in the sentences: known, everyday.
KNOWN, EVERYDAY = 2, 12


def fetch(url: str, name: str) -> bytes:
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        print(f"  download {url}")
        with urllib.request.urlopen(url, timeout=120) as r:  # noqa: S310 (fixed https addresses)
            path.write_bytes(r.read())
    return path.read_bytes()


def plain(word: str) -> str:
    return word.strip().upper().replace("ß", "SS").replace("ẞ", "SS")


def quiet(lang: str) -> re.Pattern:
    """Swear words and slurs: valid, but nobody wants to see a computer lay them."""
    part = re.split(r"^\[(\w+)\]$", QUIET.read_text(encoding="utf-8"), flags=re.M)
    lines = dict(zip(part[1::2], part[2::2]))[lang].split()
    return re.compile("|".join(f"(?:{x})" for x in lines))


def load(lang: str) -> dict[str, int]:
    """Every playable word with its level: 1 to 3, or 0 for the quiet ones."""
    words_url, text_url = SOURCES[lang]
    lines = fetch(words_url, f"{lang}-words.txt").decode("utf-8").splitlines()
    words = {w for w in map(plain, lines) if 2 <= len(w) <= LONGEST and all(c in CODE for c in w)}
    text = bz2.decompress(fetch(text_url, f"{lang}-text.tsv.bz2")).decode("utf-8")
    # The first word of a sentence is capitalized, which does not matter here.
    seen = Counter(plain(w) for w in re.findall(r"[^\W\d_]+", text))
    hush = quiet(lang)
    return {w: 0 if hush.fullmatch(w) else 3 if seen[w] >= EVERYDAY else 2 if seen[w] >= KNOWN else 1 for w in words}


def graph(words: dict[str, int]) -> list[int]:
    """The smallest graph that holds exactly these words (Daciuk et al., sorted input)."""
    order = sorted(words, key=lambda w: [CODE[c] for c in w])
    # node: list of [letter, end, level, child]
    root: list = []
    register: dict[tuple, list] = {}
    path: list[list] = [root]                    # nodes of the previous word
    before = ""

    def freeze(down_to: int) -> None:
        while len(path) > down_to + 1:
            node = path.pop()
            key = tuple((e[0], e[1], e[2], id(e[3]) if e[3] else 0) for e in node)
            path[-1][-1][3] = register.setdefault(key, node) if node else None

    for w in order:
        k = 0
        while k < min(len(w), len(before)) and w[k] == before[k]:
            k += 1
        freeze(k)
        for c in w[k:]:
            path[-1].append([CODE[c], 0, 0, None])
            path.append([])
        edge = path[-2][-1]
        edge[1], edge[2] = 1, words[w]
        before = w
    freeze(0)

    place: dict[int, int] = {}
    nodes: list[list] = []
    at = 1
    todo = [root]
    while todo:                                  # breadth first: the busy top stays together
        node = todo.pop(0) if len(todo) < 50 else todo.pop()
        if id(node) in place:
            continue
        place[id(node)] = at
        at += len(node)
        nodes.append(node)
        todo.extend(e[3] for e in node if e[3])
    out = [0]
    for node in nodes:
        for i, (letter, end, level, child) in enumerate(node):
            out.append(letter | end << 5 | (i == len(node) - 1) << 6 | level << 7 | (place[id(child)] if child else 0) << 9)
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("lang", nargs="*", default=["de", "en"])
    parser.add_argument("--stats", action="store_true", help="print letter shares instead of writing files")
    args = parser.parse_args()
    for lang in args.lang:
        words = load(lang)
        levels = Counter(words.values())
        print(f"{lang}: {len(words)} words, {levels[2]} known, {levels[3]} everyday, {levels[0]} quiet")
        if args.stats:
            count = Counter(c for w, k in words.items() if k > 1 and len(w) < 9 for c in w)
            total = sum(count.values())
            print("  " + " ".join(f"{c}{100 * count[c] / total:.1f}" for c in sorted(count, key=count.get, reverse=True)))
            continue
        edges = graph(words)
        path = OUT / f"words-{lang}.bin"
        path.write_bytes(struct.pack(f"<{len(edges)}I", *edges))
        print(f"  wrote {path.relative_to(ROOT)}, {len(edges)} edges, {path.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
