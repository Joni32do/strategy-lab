/* The lab's Flask app inside Pyodide, off the main thread.
 *
 * Only the GitHub Pages build uses this (see scripts/build_pages.py, which
 * also puts the Pyodide runtime in vendor/pyodide/ and the Python sources in
 * py/bundle.zip). Messages in: {id, method, url, body}. Messages out:
 * {id, status, body} answers and {type: 'status', text} boot progress.
 *
 * The app writes its profile and history to /data, an IndexedDB mount that
 * is saved after every request, so progress survives a closed app. */

import { loadPyodide } from '../../vendor/pyodide/pyodide.mjs';

const SITE = new URL('../../', import.meta.url);
const DATA = '/data';
const APP = '/app';

const BOOT_PY = `
import json, os, sys
sys.path.insert(0, ${JSON.stringify(APP)})
os.environ["STRATEGY_LAB_DATA"] = ${JSON.stringify(DATA)}
from strategy_lab.web.app import create_app
_client = create_app().test_client()

def handle(method, url, body):
    kw = {} if body is None else {"data": body, "content_type": "application/json"}
    r = _client.open(url, method=method, **kw)
    return json.dumps([r.status_code, r.get_data(as_text=True)])
`;

const status = (text) => postMessage({ type: 'status', text });

function syncfs(py, populate) {
  return new Promise((resolve, reject) =>
    py.FS.syncfs(populate, (err) => (err ? reject(err) : resolve())));
}

async function boot() {
  const manifest = await (await fetch(new URL('py/manifest.json', SITE))).json();
  status('Starting Python...');
  const py = await loadPyodide({ indexURL: new URL('vendor/pyodide/', SITE).href });
  status('Loading packages...');
  await py.loadPackage(manifest.packages, { messageCallback: () => {} });
  const zip = await (await fetch(new URL(manifest.bundle, SITE))).arrayBuffer();
  py.unpackArchive(zip, 'zip', { extractDir: APP });
  py.FS.mkdirTree(DATA);
  py.FS.mount(py.FS.filesystems.IDBFS, {}, DATA);
  await syncfs(py, true);
  status('Opening the lab...');
  py.runPython(BOOT_PY);
  return { py, handle: py.globals.get('handle') };
}

const ready = boot();
let saving = Promise.resolve();

onmessage = async ({ data: { id, method, url, body } }) => {
  let lab;
  try {
    lab = await ready;
  } catch (e) {
    postMessage({ id, status: 503, body: JSON.stringify({ error: `Python failed to start: ${e.message || e}` }) });
    return;
  }
  try {
    const [code, text] = JSON.parse(lab.handle(method, url, body));
    postMessage({ id, status: code, body: text });
  } catch (e) {
    postMessage({ id, status: 500, body: JSON.stringify({ error: String(e.message || e) }) });
  }
  saving = saving.then(() => syncfs(lab.py, false)).catch(() => null);
};
