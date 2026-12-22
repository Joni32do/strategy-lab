/* The island's geometry: 19 tiles, 54 corners (nodes), 72 edges, 9 docks.
 *
 * Generated once from strategy_lab/games/catan/board.py, so every id is the
 * id catanatron uses. That lets tests/test_kiesel.py play the same game on
 * both engines and compare them move by move. Coordinates are in units of
 * one hex radius, centered on the island and turned a quarter turn: the map
 * is a little taller than wide and fills a phone held upright. */

export const TILE_XY = [[0.0,-0.0],[0.0,1.732],[1.5,0.866],[1.5,-0.866],[0.0,-1.732],[-1.5,-0.866],[-1.5,0.866],[0.0,3.464],[1.5,2.598],[3.0,1.732],[3.0,-0.0],[3.0,-1.732],[1.5,-2.598],[0.0,-3.464],[-1.5,-2.598],[-3.0,-1.732],[-3.0,-0.0],[-3.0,1.732],[-1.5,2.598]];
export const NODE_XY = [[-1.0,-0.0],[-0.5,0.866],[0.5,0.866],[1.0,-0.0],[0.5,-0.866],[-0.5,-0.866],[-1.0,1.732],[-0.5,2.598],[0.5,2.598],[1.0,1.732],[2.0,1.732],[2.5,0.866],[2.0,-0.0],[2.5,-0.866],[2.0,-1.732],[1.0,-1.732],[-1.0,-1.732],[0.5,-2.598],[-0.5,-2.598],[-2.5,-0.866],[-2.0,-0.0],[-2.0,-1.732],[-2.5,0.866],[-2.0,1.732],[-1.0,3.464],[-0.5,4.33],[0.5,4.33],[1.0,3.464],[2.0,3.464],[2.5,2.598],[3.5,2.598],[4.0,1.732],[3.5,0.866],[4.0,-0.0],[3.5,-0.866],[4.0,-1.732],[3.5,-2.598],[2.5,-2.598],[2.0,-3.464],[1.0,-3.464],[-1.0,-3.464],[0.5,-4.33],[-0.5,-4.33],[-2.5,-2.598],[-2.0,-3.464],[-4.0,-1.732],[-3.5,-0.866],[-3.5,-2.598],[-4.0,-0.0],[-3.5,0.866],[-4.0,1.732],[-3.5,2.598],[-2.5,2.598],[-2.0,3.464]];
export const TILE_NODES = [[0,1,2,3,4,5],[6,7,8,9,2,1],[2,9,10,11,12,3],[4,3,12,13,14,15],[16,5,4,15,17,18],[19,20,0,5,16,21],[22,23,6,1,0,20],[24,25,26,27,8,7],[8,27,28,29,10,9],[10,29,30,31,32,11],[12,11,32,33,34,13],[14,13,34,35,36,37],[17,15,14,37,38,39],[40,18,17,39,41,42],[43,21,16,18,40,44],[45,46,19,21,43,47],[48,49,22,20,19,46],[50,51,52,23,22,49],[52,53,24,7,6,23]];
export const EDGE_NODES = [[0,1],[0,5],[0,20],[1,2],[1,6],[2,3],[2,9],[3,4],[3,12],[4,5],[4,15],[5,16],[6,7],[6,23],[7,8],[7,24],[8,9],[8,27],[9,10],[10,11],[10,29],[11,12],[11,32],[12,13],[13,14],[13,34],[14,15],[14,37],[15,17],[16,18],[16,21],[17,18],[17,39],[18,40],[19,20],[19,21],[19,46],[20,22],[21,43],[22,23],[22,49],[23,52],[24,25],[24,53],[25,26],[26,27],[27,28],[28,29],[29,30],[30,31],[31,32],[32,33],[33,34],[34,35],[35,36],[36,37],[37,38],[38,39],[39,41],[40,42],[40,44],[41,42],[43,44],[43,47],[45,46],[45,47],[46,48],[48,49],[49,50],[50,51],[51,52],[52,53]];
export const DOCK_NODES = [[25,26],[28,29],[32,33],[35,36],[38,39],[40,44],[47,45],[48,49],[52,53]];

export const TILES = TILE_XY.length;
export const NODES = NODE_XY.length;
export const EDGES = EDGE_NODES.length;

/* Lookup tables derived from the above. */
export const NODE_TILES = Array.from({ length: NODES }, () => []);
TILE_NODES.forEach((ns, t) => ns.forEach((n) => NODE_TILES[n].push(t)));

export const NODE_EDGES = Array.from({ length: NODES }, () => []);
export const NODE_NEXT = Array.from({ length: NODES }, () => []);
const byPair = new Map();
EDGE_NODES.forEach(([a, b], e) => {
  NODE_EDGES[a].push(e); NODE_EDGES[b].push(e);
  NODE_NEXT[a].push(b); NODE_NEXT[b].push(a);
  byPair.set(a * 64 + b, e); byPair.set(b * 64 + a, e);
});
export const edgeOf = (a, b) => byPair.get(a * 64 + b);

/* Which dock a corner belongs to (-1: none). */
export const NODE_DOCK = Array(NODES).fill(-1);
DOCK_NODES.forEach((ns, d) => ns.forEach((n) => { NODE_DOCK[n] = d; }));

/* Tiles that share an edge. */
export const TILE_NEXT = TILE_NODES.map((ns, t) => TILE_NODES
  .map((ms, u) => (u !== t && ms.filter((n) => ns.includes(n)).length === 2 ? u : -1)).filter((u) => u >= 0));
