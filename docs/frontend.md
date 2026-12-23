# Frontend

Plain ES modules, no build step, served by Flask from `web/`.

| Module | Role |
| --- | --- |
| `js/main.js` | boot, routes, dev live reload |
| `js/store.js` | profile, progress, catalog, events (`achieved`, `reloaded`) |
| `js/ui/home.js` | the start page: Kiesel, our other tables (`js/ui/ours.js`), then shelves of games (`strategy_lab/learn/shelves.py`) |
| `js/table/` | what our own tables share, see {doc}`tables` |
| `js/ui/game-page.js` | Play view, undo, replay, the rules and lenses panel |
| `js/ui/lab-view.js` | Lab view: strategy (cards or weights), runs, highlight window |
| `js/ui/feedback.js` | feedback sheet: a prefilled GitHub issue with the replay (`scripts/feedback.py` reads it) |
| `js/ui/level.js` | bot difficulty as one symbol (hollow circle to double ring) |
| `js/ui/cheatsheet.js` | concept cards drawer (KaTeX formulas) |
| `js/ui/history-page.js` | profile, records, replays |
| `js/views/*.js` | one `View` subclass per scene part |
| `js/lenses/*.js` | one `LensView` subclass per lens id |
| `js/skins/*.js` | `Skin` subclasses with view overrides |

## Skins

A skin is CSS tokens in `css/skins.css` under `[data-skin="<id>"]` plus an
optional map of View overrides:

```javascript
export class PaperSkin extends Skin {
  static id = 'paper';
  static label = 'Paper';
  constructor() { super(); this.views = { grid: SketchGridView, dice: PaperDiceView }; }
}
```

Three skins ship: **Paper** (default, notebook, hand-drawn boards), **Lab**
(dark) and **Minimal** (monochrome, boards as characters). Pick one under
Theme in the settings. Each skin sets `--bar`, the top bar color, which also
runs under the phone's status bar.

## Icons and fonts

Icons are referenced by name (`icon = "dice"`) and stored in
`web/assets/icons.json`, built from Lucide by `scripts/build_icons.py`.
Fonts (Bricolage Grotesque, Inter, JetBrains Mono, Caveat) and KaTeX are
vendored in `web/vendor/` with their licenses, so the app works offline.
