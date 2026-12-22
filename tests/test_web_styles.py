"""Style sheets share one name space. These checks catch what is easy to break
without noticing: an animation that lost its keyframes (its element may stay
invisible), or two files that define the same one differently."""

import re
from collections import Counter
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
CSS = "\n".join(re.sub(r"/\*.*?\*/", "", p.read_text(encoding="utf-8"), flags=re.S) for p in sorted((WEB / "css").glob("*.css")))
JS = "\n".join(p.read_text(encoding="utf-8") for p in sorted((WEB / "js").rglob("*.js")))
WORDS = {"none", "both", "infinite", "forwards", "backwards", "alternate", "linear", "ease", "ease-in", "ease-out",
         "ease-in-out", "normal", "reverse", "paused", "running", "important", "steps", "jump-none", "end", "start",
         "alternate-reverse", "initial", "inherit"}


def used() -> set[str]:
    names = set()
    for value in re.findall(r"animation(?:-name)?:\s*([^;}\"'`]+)", CSS + JS):
        value = re.sub(r"(cubic-bezier|steps|var|calc)\((?:[^()]|\([^()]*\))*\)", " ", value)
        for part in value.split(","):
            names |= {w for w in re.findall(r"(?<![\w.#$-])[a-z][\w-]*", part) if w not in WORDS}
    return names


def test_every_animation_is_defined_once():
    defined = Counter(re.findall(r"@keyframes\s+([\w-]+)", CSS + JS))
    assert used(), "found no animations, so the pattern is broken"
    assert not used() - set(defined), "used but never defined"
    assert not {n for n, c in defined.items() if c > 1}, "defined twice"
