/* Cards lens view: build a strategy from rule cards and see which card
 * decides right now. The stack is the one the Strategy Lab uses (same
 * local key), and the lab is where it plays many games.
 * Result schema: strategy_lab/lenses/cards.py. */

import { h, local } from '../dom.js';
import { icon } from '../icons.js';
import { LensView } from './lens.js';
import { botLevel, levelIcon, levelText } from '../ui/level.js';

export default class CardsLens extends LensView {
  get stack() { return local.get(`lab.stack.${this.page.id}`, null) || []; }

  requestOptions() { return { stack: this.stack }; }

  setStack(ids) { local.set(`lab.stack.${this.page.id}`, ids); this.refresh(true); }

  render(r) {
    const cards = Object.fromEntries(r.cards.map((c) => [c.id, c]));
    const steps = Object.fromEntries((r.trace?.steps || []).map((s) => [s.card, s]));
    const b = this.body;

    // --- the stack
    const list = h('ol.stack-list');
    this.stack.forEach((cid, i) => {
      const c = cards[cid];
      if (!c) return;
      const decided = r.trace?.card === cid;
      list.append(h('li.stack-card', { class: `${c.kind}${decided ? ' decided' : ''}` },
        h('span.sc-kind', c.kind === 'avoid' ? 'AVOID' : 'PICK'),
        h('span.sc-body', h('strong', c.name), h('span.sc-now.small', steps[cid]?.result || '')),
        h('span.sc-tools',
          h('button.btn.ghost.icon-only.small', { title: 'Up', disabled: i === 0, onclick: () => this.move(i, -1) }, icon('chevron-down', { cls: 'flip' })),
          h('button.btn.ghost.icon-only.small', { title: 'Down', disabled: i === this.stack.length - 1, onclick: () => this.move(i, 1) }, icon('chevron-down')),
          h('button.btn.ghost.icon-only.small', { title: 'Remove', onclick: () => this.setStack(this.stack.filter((x) => x !== cid)) }, icon('close')))));
    });
    if (!this.stack.length) list.append(h('li.stack-empty', 'Empty stack: every move is random. Add cards below; the top card is read first.'));
    b.append(h('div.lens-card', h('div.upper.muted', 'Your stack'), list, this.decision(r)));

    // --- palette
    const pal = h('div.palette');
    for (const c of r.cards) {
      if (this.stack.includes(c.id)) continue;
      pal.append(h('button.palette-card', { class: c.kind, title: c.desc, onclick: () => this.setStack([...this.stack, c.id]) },
        h('span.sc-kind', c.kind === 'avoid' ? 'AVOID' : 'PICK'), h('strong', c.name), h('span.small.muted', c.desc)));
    }
    if (pal.children.length) b.append(h('div.lens-card', h('div.upper.muted', 'Card palette: click to add'), pal));

    // --- study bots
    const bots = r.bots.filter((x) => x.cards.length);
    if (bots.length) {
      b.append(h('div.lens-card', h('div.upper.muted', 'Study a bot: copy its stack'),
        h('div.row.wrap', bots.map((x) => h('button.chip', { onclick: () => this.setStack([...x.cards]), title: x.name },
          levelIcon(botLevel(this.page.detail, x.id), 16), levelText(botLevel(this.page.detail, x.id)).split(' ').slice(1).join(' '))))));
    }

    b.append(h('div.row.end', h('button.btn', { onclick: () => this.page.setView('lab') }, icon('flask'), 'Test it in the Lab')));
  }

  decision(r) {
    const t = r.trace;
    if (!t) return h('p.small.muted.decision', this.page.state?.humanTurn ? 'Add cards to see what your stack would play.' : 'Your stack speaks when it is your turn.');
    let text;
    if (t.reason === 'card') text = `plays ${t.label} because of "${(r.cards.find((c) => c.id === t.card) || {}).name}".`;
    else if (t.reason === 'forced') text = `has only one candidate left: ${t.label}.`;
    else text = 'has no opinion here: it would pick at random.';
    const canPlay = this.page.state?.humanTurn && t.action != null;
    return h('div.decision', h('span', icon('lightbulb'), ` Your stack ${text}`),
      canPlay ? h('button.btn.small', { onclick: () => this.page.act(t.action) }, 'Play it') : null);
  }

  move(i, d) {
    const st = [...this.stack];
    [st[i], st[i + d]] = [st[i + d], st[i]];
    this.setStack(st);
  }
}
