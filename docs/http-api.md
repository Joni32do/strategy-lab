# HTTP API

The full list with descriptions is in {mod}`strategy_lab.web.app`. The
central call is `POST /api/play`:

```json
{
  "game": "tictactoe",
  "params": {},
  "seed": 1234,
  "seats": [{"kind": "human"}, {"kind": "bot", "bot": "minnie"}],
  "log": [{"p": 0, "a": 4}, {"p": 1, "a": 0}],
  "action": 8,
  "mode": "play",
  "sid": "browser-session-id",
  "since": 0
}
```

- `mode`: `play` (advance until a human must act), `step` (one bot or
  chance move), anything else (no automatic moves).
- `undo: true` rewinds to before the last human action.
- The response carries `log`, `steps` (captions, chance probabilities),
  `scene`, `status`, `legal`, `humanTurn`, `terminal`, `returns`,
  `outcome`, `replayError` and, when a game ends, `achieved`
  (new games, chapters, stars and concept cards).

`POST /api/lens/<id>` takes the same session fields plus `options`.
`POST /api/simulate` takes `game`, `params`, `stack`, `bot`, `n`, `seed`.

`POST /api/lab` takes `game`, `params`, `strategy` (`{"mode": "cards",
"stack": [...]}` or `{"mode": "weights", "weights": {card: weight}}`),
`bot`, `n` and `seed`. Game `i` uses seed `seed + i` and puts your
strategy in seat `i % players`. The response has `stats` (wins, draws,
losses, mean score, one letter per game in `outcomes`) and up to five
`highlights`, each with a `tag` ("Closest win", "Fastest loss", ...),
`seed`, `seats` and `log`. Sending those to `/api/play` with `mode: none`
replays the game exactly ({func}`~strategy_lab.core.match.play_logged`).
