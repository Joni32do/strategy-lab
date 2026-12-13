/* CodebreakView: Bulls and Cows sheets and a digit keypad (scene part
 * "codebreak", emitted by strategy_lab/games/bullscows.py).
 *
 * Part: {length, cap, live, boards: [{seat, guesses: [{code: [d], bulls, cows}],
 *        entry: [d], active, solved, secret: [d] | null}],
 *        keys: [{digit, action | null}]}
 *
 * Each sheet has `cap` rows from the start: past guesses with "nB nC"
 * counters, the row being typed, empty rows. The secret row shows "?"
 * until the game is over. The keypad has one key per digit; allowed digits
 * are actionable. Sizes never depend on the moves. */

import { h } from '../../dom.js';
import { View } from '../view.js';
import { registerView } from '../registry.js';

export class CodebreakView extends View {
  static type = 'codebreak';

  render(part) {
    const np = part.boards.length;
    const root = h('div.cb', { class: `np${np} len${part.length}` });
    const boards = h('div.cb-boards');
    for (const b of part.boards) boards.append(this.sheet(b, part));
    const keys = h('div.cb-keys');
    for (const k of part.keys) {
      const key = h('div.cb-key', { class: k.action == null ? 'off' : '' }, h('span.num', String(k.digit)));
      keys.append(this.actionable(key, k.action));
    }
    root.append(boards, keys);
    this.el.append(root);
  }

  sheet(b, part) {
    const el = h('div.cb-sheet', { class: `${b.active ? 'active' : ''}${b.solved ? ' solved' : ''}` });
    el.style.setProperty('--own', this.color(b.seat));
    el.append(h('div.cb-head', h('span.cb-name', this.name(b.seat))));
    const rows = h('div.cb-rows');
    for (let i = 0; i < part.cap; i++) {
      const g = b.guesses[i];
      const typing = !g && b.active && i === b.guesses.length;
      const digits = g ? g.code : typing ? b.entry : [];
      const row = h('div.cb-row', { class: g ? (g.bulls === part.length ? 'done hit' : 'done') : typing ? 'typing' : '' });
      const code = h('span.cb-code');
      for (let j = 0; j < part.length; j++) {
        const cur = typing && j === digits.length;
        code.append(h('span.cb-d.num', { class: cur ? 'cur' : '' }, digits[j] != null ? String(digits[j]) : ''));
      }
      row.append(code, this.answer(g));
      rows.append(row);
    }
    el.append(rows);
    const secret = h('div.cb-secret', h('span.small.muted', 'Secret'));
    const code = h('span.cb-code');
    for (let j = 0; j < part.length; j++) {
      code.append(h('span.cb-d.num', { class: b.secret ? 'shown' : 'masked' }, b.secret ? String(b.secret[j]) : '?'));
    }
    secret.append(code);
    el.append(secret);
    return el;
  }

  /* "2B 1C" as two small counters; empty rows keep the space. */
  answer(g) {
    const fb = h('span.cb-fb', { class: g ? '' : 'blank', title: g ? `${g.bulls} bulls, ${g.cows} cows` : '' });
    fb.append(h('span.cb-bull.num', `${g ? g.bulls : 0}B`), h('span.cb-cow.num', `${g ? g.cows : 0}C`));
    return fb;
  }
}
registerView(CodebreakView);
