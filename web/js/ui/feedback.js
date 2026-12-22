/* Feedback while playing: a short note becomes a prefilled GitHub issue
 * (label "feedback") in the lab's repository. The body carries the game,
 * the app version and the replay (game, params, seed, seats, log), so
 * `uv run python scripts/feedback.py` can rebuild the exact position.
 *
 * Pages describe where the player is through setFeedbackContext(fn); fn()
 * returns {id, name, view, sess, extra} or null (Kiesel gives its position as
 * `replay`, a string, instead of sess). The top bar button calls
 * openFeedback(). GitHub caps URLs near 8 KB: a long replay goes to the
 * clipboard instead, and the body asks to paste it. */

import { h } from '../dom.js';
import { icon } from '../icons.js';
import { sheet, closeSheet, toast } from './shell.js';

const REPO = 'Joni32do/strategy-lab';
const MAX_URL = 7600;
const KINDS = [['bug', 'Bug'], ['rules', 'Rules'], ['looks', 'Looks'], ['bot', 'Bot'], ['idea', 'Idea']];

let contextFn = null;
let stamp = null;

export function setFeedbackContext(fn) { contextFn = fn; }

/* The running build (version.json, served from the offline cache). */
async function buildStamp() {
  if (stamp) return stamp;
  try {
    const r = await fetch('version.json', { cache: 'no-cache' });
    stamp = r.ok ? await r.json() : {};
  } catch { stamp = {}; }
  return stamp;
}

function replayOf(sess) {
  if (!sess) return null;
  const { game, params, seed, seats, log } = sess;
  return JSON.stringify({ game, params, seed, seats, log });
}

function body({ text, kind, ctx, replay, clipped, st, size }) {
  const lines = [text.trim() || '(no text)', '', '---'];
  if (ctx) lines.push(`- Game: ${ctx.name} (\`${ctx.id}\`), ${ctx.view} view${ctx.sess ? `, step ${ctx.sess.log?.length ?? 0}` : ''}`);
  if (kind) lines.push(`- Kind: ${kind}`);
  lines.push(`- App: ${st.version || 'dev'}${st.commit ? ` (commit ${st.commit})` : ''}`);
  lines.push(`- Screen: ${size}${matchMedia('(display-mode: standalone)').matches ? ', home screen app' : ''}`);
  for (const [k, v] of Object.entries(ctx?.extra || {})) lines.push(`- ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
  if (replay) {
    lines.push('', '<details><summary>Replay</summary>', '', '```json',
      clipped ? '(copied to the clipboard: paste it here)' : replay, '```', '</details>');
  }
  return lines.join('\n');
}

function issueUrl(title, text, labels = 'feedback') {
  const q = new URLSearchParams({ title, body: text, labels });
  return `https://github.com/${REPO}/issues/new?${q}`;
}

export function openFeedback() {
  const ctx = contextFn ? contextFn() : null;
  const size = `${innerWidth}x${innerHeight}`;            // now: the keyboard will cover half of it
  buildStamp();
  let kind = '';
  const area = h('textarea.fb-text', { rows: 4, placeholder: ctx ? `What should change in ${ctx.name}?` : 'What should change?' });
  const chips = h('div.fb-kinds', KINDS.map(([id, label]) => h('button.chip', {
    type: 'button',
    onclick: (e) => {
      kind = kind === id ? '' : id;
      for (const c of chips.children) c.classList.toggle('on', c === e.currentTarget && kind === id);
    },
  }, label)));
  const attach = ctx?.sess || ctx?.replay ? h('input', { type: 'checkbox', checked: true }) : null;
  // A real link, filled in on tap: a home screen app on iOS opens it in
  // Safari, and nothing runs after an await that could lose the tap.
  const send = h('a.btn.primary.fb-send', { href: '#', target: '_blank', rel: 'noopener' }, icon('feedback'), 'Open GitHub issue');
  send.onclick = () => {
    const st = stamp || {};
    const text = area.value;
    const line = text.trim().split('\n')[0] || 'Feedback';
    const first = line.length > 90 ? `${line.slice(0, 90).replace(/\s+\S*$/, '')}...` : line;
    const title = ctx ? `[${ctx.name}] ${first}` : first;
    const replay = attach?.checked ? ctx.replay || replayOf(ctx.sess) : null;
    let url = issueUrl(title, body({ text, kind, ctx, replay, clipped: false, st, size }));
    if (url.length > MAX_URL && replay) {
      navigator.clipboard?.writeText(replay).catch(() => null);
      url = issueUrl(title, body({ text, kind, ctx, replay, clipped: true, st, size }));
      toast('The replay is long: it is on your clipboard. Paste it into the issue.', { icon: 'copy', timeout: 6000 });
    }
    send.href = url;
    setTimeout(() => closeSheet(), 0);
  };
  const content = h('div.fb',
    area, chips,
    attach ? h('label.fb-attach.small', attach, ctx.sess ? ` Attach this game (${ctx.sess.log?.length ?? 0} steps)` : ' Attach this position') : null,
    send,
    h('p.small.muted', 'Opens GitHub with everything filled in. Add a screenshot there.'));
  sheet(content, { title: 'Feedback' });
  setTimeout(() => area.focus(), 50);
}
