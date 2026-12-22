"""The picture-book rules: every game has one, short, and every moment replays."""

import pytest

from strategy_lab.core import registry
from strategy_lab.learn import guides

GAMES = [g.id for g in registry.games()]


def test_every_game_has_a_guide():
    # Siedler has its own tour in the browser (web/js/kiesel/tour.js).
    assert set(GAMES) - set(guides.GUIDES) == {"catan"}


@pytest.mark.parametrize("gid", sorted(guides.GUIDES))
def test_pages_are_short(gid):
    book = guides.GUIDES[gid]
    assert 2 <= len(book) <= 6
    for page in book:
        assert len(page.title) <= 36, page.title
        assert len(page.text) <= 130, page.text
        assert bool(page.log) != bool(page.find)


@pytest.mark.parametrize("gid", GAMES)
def test_every_moment_replays(gid):
    pages = guides.pages(registry.create(gid))
    assert len(pages) >= 2
    for page, spec in zip(pages, guides.GUIDES.get(gid, ())):
        assert len(page["frames"]) == spec.show + 1
        assert all(f["scene"]["parts"] for f in page["frames"])
