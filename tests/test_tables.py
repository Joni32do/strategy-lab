"""Our own tables that live in the browser: Kritzel, Bimmel and Stapel.

The rules are checked by ``tables_referee.mjs``, which finds every answer a
second time in a simpler way. The rest of this file checks the wiring: a name
that is misspelled in JavaScript fails silently, so it has to fail here.
"""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
WEB = HERE.parent / "web"
NODE = shutil.which("node")
TABLES = ("kritzel", "bimmel", "stapel")
JS = {p.relative_to(WEB / "js").as_posix(): p.read_text(encoding="utf-8") for p in sorted((WEB / "js").rglob("*.js"))}
ALL = "\n".join(JS.values())


def referee(check: str) -> dict:
    run = subprocess.run([NODE, str(HERE / "tables_referee.mjs"), check], capture_output=True, text=True, timeout=120)
    assert run.stdout, run.stderr[-2000:]
    out = json.loads(run.stdout)
    assert out.pop("ok"), out
    return out


@pytest.mark.skipif(NODE is None, reason="needs Node.js")
class TestRules:
    def test_kritzel_dictionary(self):
        out = referee("dictionary")
        assert out["de"]["words"] > 300_000 and out["en"]["words"] > 100_000
        assert min(out[x]["byChance"] for x in out) > 500        # the random strings met real words, too

    def test_kritzel_search_finds_every_move(self):
        out = referee("search")
        assert out["positions"] >= 12 and out["short"] > 2_000 and out["long"] > 2_000

    def test_kritzel_loses_no_letter(self):
        assert referee("letters")["games"] == 48

    def test_bimmel_net_is_the_cheapest(self):
        out = referee("net")
        assert out["cases"] == 160 and out["joined"] > 40        # sharing track mattered in many cases
        assert out["quickRight"] > 0.9 * out["cases"]

    def test_bimmel_counts_right(self):
        assert referee("trains")["games"] == 90

    def test_stapel_loses_no_card(self):
        assert referee("cards")["games"] == 220

    def test_stapel_has_a_list_for_every_market(self):
        out = referee("book")
        assert out["markets"] == 495 and out["low"] > 55         # 12 choose 8

    def test_stapel_puzzles(self):
        assert referee("puzzles")["puzzles"] == 20

    def test_same_seed_same_game(self):
        assert set(referee("seeds")) == set(TABLES)


def test_every_secret_can_be_found():
    known = set(re.findall(r"\{ id: '([\w-]+)', group: '(?:\w+)'", JS["secrets/list.js"]))
    asked = {x for name, js in JS.items() if name != "secrets/list.js" for x in re.findall(r"discover\('([\w-]+)'", js)}
    assert len(known) > 35, "found no secrets, so the pattern is broken"
    assert not asked - known, "discover() of a secret that is not in the list"
    rest = "\n".join(js for name, js in JS.items() if name != "secrets/list.js")
    lost = {x for x in known if not x.startswith("head-") and f"'{x}'" not in rest}
    assert not lost, "nobody can ever find these"


def test_every_secret_has_a_group():
    groups = set(re.findall(r"^\s*\['(\w+)', '", JS["secrets/list.js"], flags=re.M))
    used = set(re.findall(r"group: '(\w+)'", JS["secrets/list.js"]))
    assert used == groups


def test_every_icon_exists():
    names = set(json.loads((WEB / "assets/icons.json").read_text(encoding="utf-8")))
    names |= set(re.findall(r"^\s*'?([a-z][\w-]*)'?:", JS["icons.js"], flags=re.M))
    used = set(re.findall(r"\bicon\('([\w-]+)'", ALL)) | set(re.findall(r"\bicon: '([\w-]+)'", ALL))
    for table in ("kiesel", *TABLES):                            # rows of the menus: row('eye', 'Look', ...)
        used |= {x for name, js in JS.items() if name.startswith(f"{table}/") for x in re.findall(r"\brow\('([\w-]+)', ", js)}
    assert len(used) > 60, "found no icons, so the pattern is broken"
    assert not used - names


@pytest.mark.parametrize("table", TABLES)
def test_table_is_wired_up(table):
    page = (WEB / "index.html").read_text(encoding="utf-8")
    assert f"css/{table}.css" in page
    assert f"route('/{table}'" in JS["main.js"]
    ours = JS["ui/ours.js"]
    assert re.search(rf"^  {table}: \['#", ours, flags=re.M), "no poster"
    assert f"id: '{table}'" in ours


def test_every_style_sheet_is_linked():
    page = (WEB / "index.html").read_text(encoding="utf-8")
    linked = set(re.findall(r'href="css/([\w-]+)\.css', page))
    assert {p.stem for p in (WEB / "css").glob("*.css")} == linked


def test_answers_name_a_real_way():
    from strategy_lab.learn.shelves import WAYS
    assert set(re.findall(r"way: '(\w+)'", JS["ui/ours.js"])) <= {w.id for w in WAYS}
