/* The page side of the Pyodide backend: one worker, answers matched by id.
 * The worker starts on the first request; its boot progress replaces the
 * "Loading the lab..." text. */

let worker = null;
let seq = 0;
const pending = new Map();

function bootText(text) {
  const p = document.querySelector('#app .boot p');
  if (p) p.textContent = text;
}

function failAll(error) {
  for (const done of pending.values()) done({ status: 503, data: { error } });
  pending.clear();
}

function start() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'status') { bootText(data.text); return; }
    const done = pending.get(data.id);
    if (!done) return;
    pending.delete(data.id);
    let parsed = {};
    try { parsed = JSON.parse(data.body); } catch { /* not JSON: keep {} */ }
    done({ status: data.status, data: parsed });
  };
  worker.onerror = (e) => failAll(e.message || 'The Python worker stopped.');
}

/** Send one API request to the worker. Resolves to {status, data}. */
export function request(method, url, body) {
  if (!worker) start();
  const id = ++seq;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    worker.postMessage({ id, method, url, body: body === undefined ? undefined : JSON.stringify(body) });
  });
}
