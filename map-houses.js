// The buildings of the hamlet, made as real shapes: walls with gables, pitched roofs with eaves, windows,
// doors, porches, chimneys, barn doors and a church steeple. This file makes the shapes only. map.js owns
// the materials, and reads the `layer` and `tint` of every corner to decide how to paint it.
//
// `world` gives: `buildings`, a list of { outline: [[x, z], ...], kind, levels, name } in metres (x east,
// z south); ground(x, z) for the height of the land; facing(x, z) for the direction of the nearest road
// (or null); and `small`, true on phones, which leaves out the finest parts (window bars, shutters, porch rails,
// the edges of frames) for well under half the triangles.
//
// It gives back { solid, glass, count }. `solid` is one geometry of everything opaque, with position, normal, uv
// (in metres, not 0 to 1), layer (a number from SURFACES) and tint (a linear colour that multiplies the texture,
// and is the whole colour for PLAIN and METAL). `glass` is every window pane, with position, normal and lit (one
// random number per pane, for lighting some windows at dusk). Both are indexed, with flat normals, faces wound
// counter-clockwise as seen from outside. Nothing here is random from run to run: every choice comes from where
// the building stands.
//
// A town building (kind 'block', or a shop or civic building too big for a pitched roof) is made another way: its
// walls go straight up from its real outline, whatever its shape, to a flat roof behind a parapet.
//
// How every other building is made: its outline is turned to lie along its own long side, split into rectangles
// (an L becomes two), and each rectangle becomes a "wing" with four walls and a roof of its own. Wings are
// pushed a little way into each other, so their roofs meet as valleys and there is never a gap to see through.
// Every part is drawn in a small frame of its own: for a wall, x runs along the wall as seen from outside,
// y is height above the floor, and z points out of the wall.

export const SURFACES = { LAWN: 0, MEADOW: 1, FOREST: 2, GRAVEL: 3, ASPHALT: 4, CLAPBOARD: 5, SIDING: 6, BRICK: 7, STONE: 8, SHINGLE: 9, TILE: 10, BARK: 11, PLAIN: 12, METAL: 13 };

const STOREY = 2.75;                               // metres from one floor to the next in a house
const KINDS = ['house', 'barn', 'garage', 'shed', 'church', 'shop', 'civic', 'block'];

// Colours are written the way a painter would pick them, then turned into the linear numbers a shader multiplies by.
function colour(hex) {
  return [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
}
const WHITE = colour(0xf2f0ea), DARK = colour(0x24231f), SOOT = colour(0x1c1a18), STEP = colour(0xa7a59e), DECK = colour(0x8f918c), CONCRETE = colour(0x9a9892), OLDWOOD = colour(0x5b4d40), NATURAL = [1, 1, 1];
// House paint: mostly whites and creams, then pale yellow, grey-blue, sage, barn red and a few dark greys.
const PAINTS = [0xf4f1e8, 0xf4f1e8, 0xf1eee4, 0xf1eee4, 0xece8dc, 0xefe6c8, 0xe9ddb9, 0xe8d795, 0x9fb0bd, 0x8598a8, 0xa9b59a, 0x93a385, 0x8e3b2e, 0xc9c8c2, 0x5d6063, 0x4b5057].map(colour);
const BARNS = [0x8a3a2c, 0x8a3a2c, 0x7c3428, 0x93463a, 0x7b6a58, 0x6d6156, 0x8a7d6e].map(colour);      // weathered reds, then grey-browns
const SHINGLES = [0x55585c, 0x45474a, 0x6a6c6e, 0x4e5154, 0x5c4a3c, 0x6b5747, 0x5a6358].map(colour);   // greys, browns, a green-grey
const METALS = [0x6e2a24, 0x2f5a44, 0xa9adb0, 0xa9adb0, 0x7d8286].map(colour);                         // dark red, green, silver-grey
const SHUTTERS = [0x1c1c1e, 0x1c1c1e, 0x1f3a2a, 0x5a1f1c].map(colour);                                 // black, dark green, dark red
const DOORS = [0x9a2a22, 0x23375a, 0x2e5a3c, 0x222222, 0xc99a2a, 0x2f6b72, 0x6b2a3a].map(colour);
const SIGNS = [0x1f3a2a, 0x222222, 0x23375a, 0x6e2a24, 0xf2f0ea].map(colour);
// Town buildings. Brick and stone keep their own colour, a little warmer or darker from one building to the next.
const BRICKS = [[1, 1, 1], [1, 1, 1], [1, 0.95, 0.9], [1, 0.97, 0.94], [0.94, 0.9, 0.88], [0.9, 0.84, 0.8], [0.86, 0.83, 0.82]];
const STONES = [[1, 1, 1], [0.93, 0.92, 0.9], [0.86, 0.86, 0.86]];
const RENDERS = [0xe8dfc4, 0xe8dfc4, 0xb9bbb8, 0xb4c4d0, 0xc9a55c, 0xd9d4c8].map(colour);               // painted walls: cream, grey, pale blue, ochre
const SHEETS = [0xc4c7c9, 0xcbbfa6, 0xb5b8ba].map(colour);                                             // metal siding: pale grey, beige
const CAPSTONE = colour(0xd6d0c2), SHOPFRAME = colour(0x2b2c2e), UNIT = colour(0x9c9ea0), HUT = colour(0xb3b1ab), ROLLER = colour(0xb8babc);

// A steady number from 0 to 1 for a building and a purpose, so the same building always comes out the same.
function hash(seed, salt) {
  let h = seed ^ Math.imul(salt + 1, 0x9e3779b1);
  h = Math.imul(h ^ h >>> 16, 0x85ebca6b);
  h = Math.imul(h ^ h >>> 13, 0xc2b2ae35);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
function clamp(v, low, high) { return Math.max(low, Math.min(high, v)); }
function degrees(d) { return Math.tan(d * Math.PI / 180); }       // a roof pitch in degrees, as rise over run

// Is a point inside an outline?
function inside(outline, a, b) {
  let yes = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const p = outline[i], r = outline[j];
    if (p[1] > b !== r[1] > b && a < (r[0] - p[0]) * (b - p[1]) / (r[1] - p[1]) + p[0]) yes = !yes;
  }
  return yes;
}

// Where to put windows of one width along a wall: evenly, never nearer than `edge` to a corner.
function spread(len, w, gap, edge) {
  const room = len - 2 * edge - w, list = [];
  if (room < 0) return list;
  const n = 1 + Math.floor(room / (w + gap)), step = n > 1 ? Math.min(len / n, room / (n - 1)) : 0;
  for (let i = 0; i < n; i++) list.push(len / 2 + (i - (n - 1) / 2) * step);
  return list;
}

// Splits an outline that is nearly all right angles into rectangles: the biggest first, then what is left.
// `q` is the outline in the building's own frame. Gives null when the outline is not that kind of shape.
function split(q, area) {
  const runs = [];
  let slanted = 0, around = 0;
  for (let i = 0; i < q.length; i++) {
    const p = q[i], r = q[(i + 1) % q.length], da = r[0] - p[0], db = r[1] - p[1], l = Math.hypot(da, db);
    around += l;
    if (Math.min(Math.abs(da), Math.abs(db)) > l * 0.34) slanted += l;          // more than about 20 degrees off square
    const lies = Math.abs(da) >= Math.abs(db) ? 0 : 1, where = lies ? (p[0] + r[0]) / 2 : (p[1] + r[1]) / 2;
    const last = runs[runs.length - 1];
    if (last && last.lies === lies) { last.sum += where * l; last.weight += l; } else runs.push({ lies: lies, sum: where * l, weight: l });
  }
  if (runs.length > 1 && runs[0].lies === runs[runs.length - 1].lies) { const end = runs.pop(); runs[0].sum += end.sum; runs[0].weight += end.weight; }
  if (slanted > around * 0.12 || runs.length < 4) return null;
  runs.forEach(function (r) { r.at = r.sum / r.weight; });
  // Walls that are nearly in line are put exactly in line, so no sliver of a wing is made.
  [0, 1].forEach(function (lies) {
    const set = runs.filter(function (r) { return r.lies === lies; }).sort(function (m, n) { return m.at - n.at; });
    for (let i = 0; i < set.length;) {
      let j = i, sum = 0, weight = 0;
      while (j < set.length && set[j].at - set[i].at < 0.75) { sum += set[j].at * set[j].weight; weight += set[j].weight; j++; }
      for (let k = i; k < j; k++) set[k].at = sum / weight;
      i = j;
    }
  });
  const corners = runs.map(function (r, i) { const next = runs[(i + 1) % runs.length]; return r.lies ? [r.at, next.at] : [next.at, r.at]; });
  function lines(k) {
    const all = corners.map(function (c) { return c[k]; }).sort(function (m, n) { return m - n; });
    return all.filter(function (v, i) { return !i || v - all[i - 1] > 1e-6; });
  }
  // Lay a grid through every corner and note which squares of it are inside the building.
  const as = lines(0), bs = lines(1), na = as.length - 1, nb = bs.length - 1;
  if (na < 1 || nb < 1 || na * nb > 300) return null;
  const filled = [], taken = [];
  let covered = 0;
  for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
    const yes = inside(corners, (as[i] + as[i + 1]) / 2, (bs[j] + bs[j + 1]) / 2);
    filled.push(yes); taken.push(false);
    if (yes) covered += (as[i + 1] - as[i]) * (bs[j + 1] - bs[j]);
  }
  if (covered < area * 0.7 || covered > area * 1.4) return null;
  // The largest rectangle of filled squares; with `fresh`, only of squares no rectangle has taken yet.
  function biggest(fresh) {
    let best = null;
    for (let i0 = 0; i0 < na; i0++) for (let j0 = 0; j0 < nb; j0++) for (let i1 = i0; i1 < na; i1++) for (let j1 = j0; j1 < nb; j1++) {
      let good = true;
      for (let i = i0; i <= i1 && good; i++) for (let j = j0; j <= j1 && good; j++) good = filled[i * nb + j] && !(fresh && taken[i * nb + j]);
      if (!good) break;
      const size = (as[i1 + 1] - as[i0]) * (bs[j1 + 1] - bs[j0]);
      if (!best || size > best.size + 1e-6) best = { a0: as[i0], a1: as[i1 + 1], b0: bs[j0], b1: bs[j1 + 1], size: size, i0: i0, i1: i1, j0: j0, j1: j1 };
    }
    return best;
  }
  const rects = [];
  for (let r = biggest(false), tries = 0; r && tries < 40; r = biggest(true), tries++) {
    for (let i = r.i0; i <= r.i1; i++) for (let j = r.j0; j <= r.j1; j++) taken[i * nb + j] = true;
    if (!rects.length || (rects.length < 7 && Math.min(r.a1 - r.a0, r.b1 - r.b0) >= 0.9 && r.size >= 2)) rects.push(r);   // bumps too small to matter are dropped
  }
  return rects.length ? rects : null;
}

// Do two rectangles share a stretch of wall? Says which way the first lies from the second, and how much is shared.
function touch(r, c) {
  const alongA = Math.min(r.a1, c.a1) - Math.max(r.a0, c.a0), alongB = Math.min(r.b1, c.b1) - Math.max(r.b0, c.b0);
  if (Math.abs(r.a0 - c.a1) < 1e-6 && alongB > 0.3) return { oa: 1, ob: 0, shared: alongB };
  if (Math.abs(r.a1 - c.a0) < 1e-6 && alongB > 0.3) return { oa: -1, ob: 0, shared: alongB };
  if (Math.abs(r.b0 - c.b1) < 1e-6 && alongA > 0.3) return { oa: 0, ob: 1, shared: alongA };
  if (Math.abs(r.b1 - c.b0) < 1e-6 && alongA > 0.3) return { oa: 0, ob: -1, shared: alongA };
  return null;
}

// Does an outline cross over itself anywhere?
function tangled(poly) {
  const n = poly.length;
  function side(p, r, c) { return (r[0] - p[0]) * (c[1] - p[1]) - (r[1] - p[1]) * (c[0] - p[0]); }
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (!i && j === n - 1) continue;                                          // the last side meets the first at a corner, which is no crossing
    const a = poly[i], b = poly[(i + 1) % n], c = poly[j], d = poly[(j + 1) % n];
    if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
  }
  return false;
}

// Cuts a flat outline into triangles by snipping off one corner at a time. The outline must run clockwise on a map
// (x east, z south, which is the way `town` winds it). Gives corner numbers in threes, or null if it gets stuck,
// which should not happen for an outline that does not cross itself.
function snip(poly) {
  const left = poly.map(function (p, i) { return i; }), out = [];
  while (left.length > 3) {
    let cut = false;
    for (let k = 0; k < left.length && !cut; k++) {
      const i0 = left[(k + left.length - 1) % left.length], i1 = left[k], i2 = left[(k + 1) % left.length], p = poly[i0], v = poly[i1], r = poly[i2];
      const turn = (v[0] - p[0]) * (r[1] - v[1]) - (v[1] - p[1]) * (r[0] - v[0]);
      if (turn > 1e-9) continue;                                              // a corner that turns inward cannot be snipped yet
      let empty = true;
      if (turn < -1e-9) for (let j = 0; j < left.length && empty; j++) {
        const c = poly[left[j]];
        if (left[j] === i0 || left[j] === i1 || left[j] === i2) continue;
        const e0 = (v[0] - p[0]) * (c[1] - p[1]) - (v[1] - p[1]) * (c[0] - p[0]), e1 = (r[0] - v[0]) * (c[1] - v[1]) - (r[1] - v[1]) * (c[0] - v[0]), e2 = (p[0] - r[0]) * (c[1] - r[1]) - (p[1] - r[1]) * (c[0] - r[0]);
        empty = !(e0 <= 1e-9 && e1 <= 1e-9 && e2 <= 1e-9);                    // another corner lies in this triangle
      }
      if (!empty) continue;
      if (turn < -1e-9) out.push([i0, i1, i2]);                               // a point on a straight run is just dropped
      left.splice(k, 1);
      cut = true;
    }
    if (!cut) return null;
  }
  out.push(left);
  return out;
}

export function makeHouses(THREE, world) {
  const S = SURFACES, small = !!world.small;
  // Lists of numbers that grow as they are filled. They are kept as 32-bit numbers from the start, so that a
  // whole city (millions of corners) does not need several times its own size in memory while it is being made.
  function list(Kind) { return { a: new Kind(1 << 14), n: 0 }; }
  function put(l, v) {
    if (l.n === l.a.length) { const more = new l.a.constructor(l.a.length * 2); more.set(l.a); l.a = more; }
    l.a[l.n++] = v;
  }
  const at = list(Float32Array), up = list(Float32Array), uv = list(Float32Array), layer = list(Float32Array), tint = list(Float32Array), order = list(Uint32Array);   // the solid parts
  const paneAt = list(Float32Array), paneUp = list(Float32Array), paneLit = list(Float32Array), paneOrder = list(Uint32Array);                                       // the window glass
  let f = null;                 // the frame being drawn in: where its origin is, and which way its x points
  let seed = 0, panes = 0;      // the building's own number for random choices, and how many panes it has so far
  let look = null, base = 0;    // the building's materials and sizes, and how far below the floor its foundation goes

  function chance(salt) { return hash(seed, salt); }
  function pick(list, salt) { return list[Math.floor(chance(salt) * list.length) % list.length]; }
  function height(x, z) { const h = world.ground ? +world.ground(x, z) : 0; return isFinite(h) ? h : 0; }

  // A frame set inside another: its origin, and the direction of its x, both measured in the parent.
  function within(parent, x, y, z, ax, az) {
    return { x: parent.x + x * parent.c - z * parent.s, y: parent.y + y, z: parent.z + x * parent.s + z * parent.c,
      c: ax * parent.c - az * parent.s, s: ax * parent.s + az * parent.c };
  }

  // One flat face. `p` is its corners in the current frame, three numbers each, in order round the edge.
  // (hx, hy, hz) is roughly the way the face should look, so the corners can be given in either order.
  // The texture runs level across a wall and up it; on a roof it runs along the eave and up the slope.
  function face(kind, shade, p, hx, hy, hz) {
    const n = p.length / 3;
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < n; i++) {
      const a = i * 3, b = (i + 1) % n * 3;
      nx += (p[a + 1] - p[b + 1]) * (p[a + 2] + p[b + 2]);
      ny += (p[a + 2] - p[b + 2]) * (p[a] + p[b]);
      nz += (p[a] - p[b]) * (p[a + 1] + p[b + 1]);
    }
    const size = Math.hypot(nx, ny, nz);
    if (!(size > 1e-6)) return;
    const turned = nx * hx + ny * hy + nz * hz < 0, sign = (turned ? -1 : 1) / size;
    nx *= sign; ny *= sign; nz *= sign;
    const lean = Math.hypot(nx, nz);
    let ux = 1, uz = 0, vx = 0, vy = 0, vz = ny > 0 ? -1 : 1;                 // a level face: u east, v north or south
    if (lean > 1e-4) { ux = nz / lean; uz = -nx / lean; vx = ny * uz; vy = nz * ux - nx * uz; vz = -ny * ux; }
    const first = at.n / 3;
    for (let k = 0; k < n; k++) {
      const i = (turned ? n - 1 - k : k) * 3, x = p[i], y = p[i + 1], z = p[i + 2];
      put(at, f.x + x * f.c - z * f.s); put(at, f.y + y); put(at, f.z + x * f.s + z * f.c);
      put(up, nx * f.c - nz * f.s); put(up, ny); put(up, nx * f.s + nz * f.c);
      put(uv, x * ux + z * uz); put(uv, x * vx + y * vy + z * vz);
      put(layer, kind);
      put(tint, shade[0]); put(tint, shade[1]); put(tint, shade[2]);
    }
    for (let k = 1; k + 1 < n; k++) { put(order, first); put(order, first + k); put(order, first + k + 1); }
  }

  // The chosen sides of a box. `sides` holds a letter for each side wanted: X, Y, Z for the far sides, x, y, z for the near ones.
  function box(kind, shade, x0, x1, y0, y1, z0, z1, sides) {
    for (let i = 0; i < sides.length; i++) {
      const side = sides[i];
      if (side === 'X') face(kind, shade, [x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1], 1, 0, 0);
      else if (side === 'x') face(kind, shade, [x0, y0, z0, x0, y1, z0, x0, y1, z1, x0, y0, z1], -1, 0, 0);
      else if (side === 'Y') face(kind, shade, [x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1], 0, 1, 0);
      else if (side === 'y') face(kind, shade, [x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1], 0, -1, 0);
      else if (side === 'Z') face(kind, shade, [x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], 0, 0, 1);
      else face(kind, shade, [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0], 0, 0, -1);
    }
  }

  // One pane of glass, looking out along z. All four corners share one random number for lighting it at dusk.
  function pane(x0, x1, y0, y1, z) {
    const first = paneAt.n / 3, lit = chance(900 + panes++), xs = [x0, x1, x1, x0], ys = [y0, y0, y1, y1];
    for (let k = 0; k < 4; k++) {
      put(paneAt, f.x + xs[k] * f.c - z * f.s); put(paneAt, f.y + ys[k]); put(paneAt, f.z + xs[k] * f.s + z * f.c);
      put(paneUp, -f.s); put(paneUp, 0); put(paneUp, f.c);
      put(paneLit, lit);
    }
    [0, 1, 2, 0, 2, 3].forEach(function (k) { put(paneOrder, first + k); });
  }

  // One side of a roof, as a slab with thickness. `pts` is its cross-section from the eave up to the top, as [z, y]
  // pairs; `side` is 1 or -1 for which way it slopes; `spans` says how far along x each piece of it runs.
  // The top takes the roof material; the edges and the underside are painted trim. `cap` closes the top edge too,
  // for a roof that leans on a wall instead of meeting another slab at a ridge.
  function slab(kind, shade, edge, pts, side, spans, thick, cap) {
    const end = pts.length - 1, ez = pts[end][0] * side, ey = pts[end][1];
    if (cap) face(S.PLAIN, edge, [spans[end - 1][0], ey, ez, spans[end - 1][1], ey, ez, spans[end - 1][1], ey + thick, ez, spans[end - 1][0], ey + thick, ez], 0, 0, -side);
    for (let i = 0; i + 1 < pts.length; i++) {
      const z0 = pts[i][0] * side, y0 = pts[i][1], z1 = pts[i + 1][0] * side, y1 = pts[i + 1][1], x0 = spans[i][0], x1 = spans[i][1];
      if (x1 - x0 < 0.01) continue;
      face(kind, shade, [x0, y0 + thick, z0, x1, y0 + thick, z0, x1, y1 + thick, z1, x0, y1 + thick, z1], 0, 1, 0);
      face(S.PLAIN, edge, [x0, y0, z0, x1, y0, z0, x1, y1, z1, x0, y1, z1], 0, -1, 0);
      face(S.PLAIN, edge, [x0, y0, z0, x0, y0 + thick, z0, x0, y1 + thick, z1, x0, y1, z1], -1, 0, 0);
      face(S.PLAIN, edge, [x1, y0, z0, x1, y0 + thick, z0, x1, y1 + thick, z1, x1, y1, z1], 1, 0, 0);
      // The lower edge, wherever no lower piece carries on from it.
      const below = i && spans[i - 1][1] - spans[i - 1][0] >= 0.01 ? spans[i - 1] : [x0, x0];
      const left = Math.min(x1, below[0]), right = Math.max(x0, below[1]);
      if (left - x0 > 0.01) face(S.PLAIN, edge, [x0, y0, z0, left, y0, z0, left, y0 + thick, z0, x0, y0 + thick, z0], 0, 0, side);
      if (x1 - right > 0.01) face(S.PLAIN, edge, [right, y0, z0, x1, y0, z0, x1, y0 + thick, z0, right, y0 + thick, z0], 0, 0, side);
    }
  }

  // A four-sided pointed roof, for a cupola or a spire.
  function spire(kind, shade, x, z, half, y0, y1) {
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const p = c[i], r = c[(i + 1) % 4];
      face(kind, shade, [x + p[0] * half, y0, z + p[1] * half, x + r[0] * half, y0, z + r[1] * half, x, y1, z], p[0] + r[0], 0.5, p[1] + r[1]);
    }
  }

  // A frame of four boards round an opening, standing `deep` off the wall, with its outer and inner edges unless on a phone.
  function surround(l, r, y, t, e, deep, sill) {
    face(S.PLAIN, look.frame, [l - e, t, deep, r + e, t, deep, r + e, t + e, deep, l - e, t + e, deep], 0, 0, 1);
    face(S.PLAIN, look.frame, [l - e, y, deep, l, y, deep, l, t, deep, l - e, t, deep], 0, 0, 1);
    face(S.PLAIN, look.frame, [r, y, deep, r + e, y, deep, r + e, t, deep, r, t, deep], 0, 0, 1);
    const foot = sill ? y - e : y;
    if (sill) face(S.PLAIN, look.frame, [l - e, y - e, deep, r + e, y - e, deep, r + e, y, deep, l - e, y, deep], 0, 0, 1);
    if (small) return;
    face(S.PLAIN, look.frame, [l - e, t + e, 0, r + e, t + e, 0, r + e, t + e, deep, l - e, t + e, deep], 0, 1, 0);
    face(S.PLAIN, look.frame, [l - e, foot, 0, l - e, foot, deep, l - e, t + e, deep, l - e, t + e, 0], -1, 0, 0);
    face(S.PLAIN, look.frame, [r + e, foot, 0, r + e, foot, deep, r + e, t + e, deep, r + e, t + e, 0], 1, 0, 0);
    if (sill) face(S.PLAIN, look.frame, [l - e, foot, 0, r + e, foot, 0, r + e, foot, deep, l - e, foot, deep], 0, -1, 0);
    else {                                                                    // a door: just the feet of its two side boards
      face(S.PLAIN, look.frame, [l - e, foot, 0, l, foot, 0, l, foot, deep, l - e, foot, deep], 0, -1, 0);
      face(S.PLAIN, look.frame, [r, foot, 0, r + e, foot, 0, r + e, foot, deep, r, foot, deep], 0, -1, 0);
    }
    face(S.PLAIN, look.frame, [l, t, 0, r, t, 0, r, t, deep, l, t, deep], 0, -1, 0);
    face(S.PLAIN, look.frame, [l, y, 0, l, y, deep, l, t, deep, l, t, 0], 1, 0, 0);
    face(S.PLAIN, look.frame, [r, y, 0, r, y, deep, r, t, deep, r, t, 0], -1, 0, 0);
    if (sill) face(S.PLAIN, look.frame, [l, y, 0, r, y, 0, r, y, deep, l, y, deep], 0, 1, 0);
  }

  // A corner board up the end of a wall, from its outer edge at x = `from` to its inner edge at x = `to`: its front,
  // its inner edge, and its foot (seen when looking up at a house on a slope). Where the board round the corner
  // is missing, `bare` adds the outer edge that board would have covered.
  function boardAt(from, to, h, bare) {
    const inward = to > from ? 1 : -1;
    face(S.PLAIN, look.trim, [from, 0, 0.03, to, 0, 0.03, to, h, 0.03, from, h, 0.03], 0, 0, 1);
    face(S.PLAIN, look.trim, [to, 0, 0, to, 0, 0.03, to, h, 0.03, to, h, 0], inward, 0, 0);
    face(S.PLAIN, look.trim, [from, 0, 0, to, 0, 0, to, 0, 0.03, from, 0, 0.03], 0, -1, 0);
    if (bare) face(S.PLAIN, look.trim, [from, 0, 0, from, 0, 0.03, from, h, 0.03, from, h, 0], -inward, 0, 0);
  }

  // A window: a white frame standing off the wall, the glass just inside it, two bars, and perhaps shutters.
  function windowAt(x, y, w, h, shut, bars) {
    const l = x - w / 2, r = x + w / 2, t = y + h;
    surround(l, r, y, t, 0.09, 0.05, true);
    pane(l, r, y, t, 0.02);
    if (small) return;
    if (bars) {                                                               // 'rail' is the one bar across, with none up and down
      box(S.PLAIN, look.frame, l, r, y + h / 2 - 0.02, y + h / 2 + 0.02, 0, 0.035, 'Z');
      if (bars !== 'rail') box(S.PLAIN, look.frame, x - 0.02, x + 0.02, y, t, 0, 0.035, 'Z');
    }
    if (shut) {
      box(S.PLAIN, shut, l - 0.51, l - 0.09, y, t, 0, 0.03, 'ZYyx');
      box(S.PLAIN, shut, r + 0.09, r + 0.51, y, t, 0, 0.03, 'ZYyX');
    }
  }

  // A door with its frame. `light` puts a small pane of glass in its top; `pair` draws the line between two leaves.
  function doorAt(x, w, h, shade, light, pair) {
    const l = x - w / 2, r = x + w / 2;
    face(S.PLAIN, shade, [l, 0, 0.03, r, 0, 0.03, r, h, 0.03, l, h, 0.03], 0, 0, 1);
    surround(l, r, 0, h, 0.1, 0.06, false);
    if (light) pane(x - w * 0.3, x + w * 0.3, h - 0.72, h - 0.2, 0.045);
    if (pair && !small) box(S.PLAIN, DARK, x - 0.015, x + 0.015, 0, h, 0, 0.04, 'Z');
  }

  // Steps down from a door or a porch to the ground in front of it, as many as the drop needs.
  function stepsAt(x, w, z, top, shade) {
    const drop = top - (height(f.x + x * f.c - (z + 0.7) * f.s, f.z + x * f.s + (z + 0.7) * f.c) - f.y);
    const n = clamp(Math.round(drop / 0.19) - 1, 1, 7), rise = Math.max(drop, 0.2) / (n + 1);
    for (let k = 1; k <= n; k++) box(S.PLAIN, shade, x - w / 2, x + w / 2, base, top - k * rise, z + (k - 1) * 0.3, z + k * 0.3, k > 1 ? 'YZxX' : 'YZxXz');
  }

  // A brick chimney through the roof of a wing, drawn in the wing's own frame.
  function chimneyAt(w, x, z) {
    const hx = 0.36, hz = 0.28, y0 = w.under(Math.abs(z) + hz) - 0.3, y1 = w.H + w.rise + 0.95;
    box(S.BRICK, NATURAL, x - hx, x + hx, y0, y1, z - hz, z + hz, 'xXzZ');
    if (!small) box(S.BRICK, NATURAL, x - hx - 0.05, x + hx + 0.05, y1, y1 + 0.12, z - hz - 0.05, z + hz + 0.05, 'xXzZy');
    const lip = small ? 0 : 0.05, top = small ? y1 : y1 + 0.12;
    face(S.PLAIN, SOOT, [x - hx - lip, top, z - hz - lip, x + hx + lip, top, z - hz - lip, x + hx + lip, top, z + hz + lip, x - hx - lip, top, z + hz + lip], 0, 1, 0);
  }

  // A small square turret astride the ridge: a cupola with dark slats when `slats` is set, else a plain metal vent.
  function turretAt(w, x, half, tall, slats) {
    const y0 = w.under(half) - 0.1, y1 = w.H + w.rise + tall, lip = slats ? 0.18 : 0.08;
    if (slats) {
      box(look.trim ? S.PLAIN : look.wall, look.trim || look.paint, x - half, x + half, y0, y1, -half, half, 'xXzZ');
      const low = w.H + w.rise + w.thick + 0.25;
      box(S.PLAIN, DARK, x - half * 0.62, x + half * 0.62, low, y1 - 0.12, -half - 0.02, half + 0.02, 'zZ');
      box(S.PLAIN, DARK, x - half - 0.02, x + half + 0.02, low, y1 - 0.12, -half * 0.62, half * 0.62, 'xX');
    } else box(S.METAL, look.roofTint, x - half, x + half, y0, y1, -half, half, 'xXzZ');
    box(S.PLAIN, look.edge, x - half - lip, x + half + lip, y1, y1 + 0.07, -half - lip, half + lip, 'xXzZy');
    spire(slats ? look.roof : S.METAL, look.roofTint, x, 0, half + lip, y1 + 0.07, y1 + 0.07 + half * (slats ? 1.1 : 0.9));
  }

  // A big sliding barn door, hung in front of the wall on a rail, with a white border and cross braces.
  function barnDoorAt(x, w, h, len) {
    const l = x - w / 2, r = x + w / 2, e = 0.14, z = 0.08;
    box(S.PLAIN, look.door, l, r, 0, h, 0, 0.06, 'ZxXYy');
    box(S.PLAIN, look.frame, l, r, h - e, h, 0, z, 'Z');
    box(S.PLAIN, look.frame, l, r, 0, e, 0, z, 'Z');
    box(S.PLAIN, look.frame, l, l + e, e, h - e, 0, z, 'Z');
    box(S.PLAIN, look.frame, r - e, r, e, h - e, 0, z, 'Z');
    box(S.PLAIN, DARK, Math.max(0.1, l - 0.2), Math.min(len - 0.1, r + w * 0.8), h + 0.02, h + 0.14, 0, 0.1, 'ZYyxX');
    if (small) return;
    [1, -1].forEach(function (way) {                                          // the two braces of the X
      const ax = way > 0 ? l + e : r - e, bx = way > 0 ? r - e : l + e, ay = e, by = h - e, l2 = Math.hypot(bx - ax, by - ay);
      const px = -(by - ay) / l2 * 0.07, py = (bx - ax) / l2 * 0.07;
      face(S.PLAIN, look.frame, [ax - px, ay - py, z, bx - px, by - py, z, bx + px, by + py, z, ax + px, ay + py, z], 0, 0, 1);
    });
  }

  // A town building: walls straight up from its real outline, a flat roof behind a parapet, shopfronts at street
  // level and a grid of windows above. `q` is its outline in its own frame, which (cx, cz) and (ux, uz) place on the map.
  function town(q, cx, cz, ux, uz, area, levels) {
    // The outline, wound so the outside is where a wall's frame points, and with points that are not corners dropped.
    let poly = q.map(function (p) { return [p[0], p[1]]; }), twice = 0, a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    poly.forEach(function (p, i) {
      const r = poly[(i + 1) % poly.length];
      twice += p[0] * r[1] - r[0] * p[1];
      a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); b0 = Math.min(b0, p[1]); b1 = Math.max(b1, p[1]);
    });
    if (twice > 0) poly.reverse();
    for (let i = 0; poly.length > 3 && i < poly.length;) {
      const p = poly[(i + poly.length - 1) % poly.length], v = poly[i], r = poly[(i + 1) % poly.length];
      const ax = v[0] - p[0], ay = v[1] - p[1], bx = r[0] - v[0], by = r[1] - v[1], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (la < 0.05 || (Math.abs(ax * by - ay * bx) < 0.02 * Math.hypot(ax + bx, ay + by) && ax * bx + ay * by > 0)) poly.splice(i, 1); else i++;   // within 2 cm of a straight line
    }
    let cut = tangled(poly) ? null : snip(poly);
    if (!cut) { poly = [[a0, b1], [a1, b1], [a1, b0], [a0, b0]]; cut = snip(poly); }      // an outline that crosses itself: use the box round it
    const n = poly.length;

    // How tall it is, and what it is made of. A very large footprint is one tall storey: a supermarket or a warehouse.
    const r = chance(40), m = chance(41);
    const floors = levels ? clamp(Math.round(levels), 1, 8) : area > 1800 ? 1 : r < (area < 150 ? 0.6 : 0.4) ? 2 : r < 0.86 ? 3 : 4;
    const big = floors === 1 && area > 1800, roofY = big ? 6.2 : 3.7 + (floors - 1) * 3.1, top = roofY + 0.5;
    let wall = S.BRICK, paint = pick(BRICKS, 42);
    if (big) { wall = S.METAL; paint = pick(SHEETS, 42); }
    else if (m >= 0.6 && m < 0.74) { wall = S.STONE; paint = pick(STONES, 42); }
    else if (m >= 0.74) { wall = S.PLAIN; paint = pick(RENDERS, 42); }
    const dark = 0.1 + 0.06 * chance(43), band = wall === S.BRICK && floors > 1 && !small;
    look = { frame: WHITE, base: chance(5) < 0.3 ? S.STONE : S.PLAIN };
    look.baseTint = look.base === S.STONE ? NATURAL : CONCRETE;

    // The floor and the foot of the foundation, as for a house. The ground is felt every few metres along each
    // wall, a little way out from it (where the steps come down), and on a grid across the inside.
    let high = -Infinity, low = Infinity;
    function feel(a, b, both) { const h = height(cx + a * ux - b * uz, cz + a * uz + b * ux); if (both) high = Math.max(high, h); low = Math.min(low, h); }
    poly.forEach(function (p, i) {
      const to = poly[(i + 1) % n], len = Math.hypot(to[0] - p[0], to[1] - p[1]), steps = Math.max(1, Math.ceil(len / 4));
      for (let k = 0; k < steps; k++) {
        const a = p[0] + (to[0] - p[0]) * k / steps, b = p[1] + (to[1] - p[1]) * k / steps;
        feel(a, b, true);
        feel(a - (to[1] - p[1]) / len * 3.6, b + (to[0] - p[0]) / len * 3.6, false);
        feel(a - (to[1] - p[1]) / len * 1.5, b + (to[0] - p[0]) / len * 1.5, false);
      }
    });
    const grid = clamp(Math.ceil(Math.max(a1 - a0, b1 - b0) / 6), 2, 12);
    for (let i = 0; i < grid; i++) for (let j = 0; j < grid; j++) {
      const a = a0 + (a1 - a0) * (i + 0.5) / grid, b = b0 + (b1 - b0) * (j + 0.5) / grid;
      if (inside(poly, a, b)) feel(a, b, true);
    }
    const B = { x: cx, y: high + 0.4, z: cz, c: ux, s: uz };
    base = low - 0.6 - B.y;

    // Its walls, one for each side of the outline, and which of them looks at the road.
    const road = world.facing ? world.facing(cx, cz) : null, known = !!road && isFinite(road[0]) && isFinite(road[1]) && Math.hypot(road[0], road[1]) > 0.01;
    const fa = known ? road[0] * ux + road[1] * uz : 0, fb = known ? -road[0] * uz + road[1] * ux : 0;
    const walls = poly.map(function (p, i) {
      const to = poly[(i + 1) % n], len = Math.hypot(to[0] - p[0], to[1] - p[1]), da = (to[0] - p[0]) / len, db = (to[1] - p[1]) / len;
      return { p: p, len: len, da: da, db: db, toRoad: -db * fa + da * fb };       // with no road known, the longest wall is the front
    });
    let front = null, dock = null;
    walls.forEach(function (w) { if (w.len >= 2.6 && (!front || w.toRoad + w.len * (known ? 0.002 : 1) > front.toRoad + front.len * (known ? 0.002 : 1))) front = w; });
    // A warehouse has a loading door, on the long wall that looks least at the road.
    if (big) walls.forEach(function (w) { if (w !== front && w.len >= 6 && (!dock || w.len * 0.01 - w.toRoad > dock.len * 0.01 - dock.toRoad)) dock = w; });
    // Is this stretch of a wall really on the outside? (On a tangled outline another part of the building may stand in front of it.)
    function free(w, x, half) {
      return [x - half, x + half].every(function (s) { return !inside(poly, w.p[0] + s * w.da - 0.3 * w.db, w.p[1] + s * w.db + 0.3 * w.da); });
    }

    walls.forEach(function (w) {
      const len = w.len;
      f = within(B, w.p[0], 0, w.p[1], w.da, w.db);
      face(wall, paint, [0, 0, 0, len, 0, 0, len, top, 0, 0, top, 0], 0, 0, 1);
      face(look.base, look.baseTint, [0, base, 0, len, base, 0, len, 0, 0, 0, 0, 0], 0, 0, 1);
      // The stone band between the shopfronts and the floor above.
      if (band && len > 0.3) box(S.PLAIN, CAPSTONE, -0.08, len + 0.08, 3.08, 3.36, 0, 0.08, 'xXyYzZ');
      // The door, where a shopfront would have been nearest the middle of the front wall.
      const shops = len > 5 && !big ? spread(len, 2.2, 0.8, 0.7) : [];
      let door = null;
      if (w === front) {
        door = len / 2;
        let near = Infinity;
        shops.forEach(function (x) { if (Math.abs(x - len / 2) < near) { near = Math.abs(x - len / 2); door = x; } });
        if (!free(w, door, 1.1)) door = null;
      }
      look.frame = SHOPFRAME;
      if (door !== null) {
        doorAt(door, 1.6, 2.4, pick(DOORS, 6), false, false);
        pane(door - 0.7, door - 0.05, 0.3, 2.25, 0.045);                      // two glazed leaves
        pane(door + 0.05, door + 0.7, 0.3, 2.25, 0.045);
        stepsAt(door, 2.1, 0, 0, STEP);
      }
      if (big) {
        // A strip of high windows along the front, and the loading door.
        if (w === front) spread(len, 2.2, 1.4, 2).forEach(function (x) { if (free(w, x, 1.3)) windowAt(x, 3.6, 2.2, 0.9, null, false); });
        if (w === dock && free(w, len / 2, 2.2)) {
          doorAt(len / 2, 3.6, 4.2, ROLLER, false, false);
          if (!small) for (let k = 1; k < 6; k++) box(S.PLAIN, STEP, len / 2 - 1.76, len / 2 + 1.76, 4.2 * k / 6 - 0.012, 4.2 * k / 6 + 0.012, 0, 0.035, 'Z');
        }
      } else {
        shops.forEach(function (x) { if ((door === null || Math.abs(x - door) > 2.2) && free(w, x, 1.3)) windowAt(x, 0.4, 2.2, 2.3, null, false); });
        look.frame = WHITE;
        for (let k = 1; k < floors; k++) spread(len, 1, 1.6, 0.8).forEach(function (x) { if (free(w, x, 0.7)) windowAt(x, 3.4 + (k - 1) * 3.1 + 0.9, 1, 1.6, null, 'rail'); });
      }
      look.frame = WHITE;
    });

    // The roof: the outline cut into triangles, half a metre below the top of the walls. The parapet round it
    // is a cap of stone on top of each wall and a face down its inner side, joined at every corner.
    f = B;
    const flat = [dark, dark, dark];
    cut.forEach(function (t) {
      const p = poly[t[0]], v = poly[t[1]], to = poly[t[2]];
      if (Math.abs((v[0] - p[0]) * (to[1] - p[1]) - (v[1] - p[1]) * (to[0] - p[0])) < 2e-4) return;
      face(S.PLAIN, flat, [p[0], roofY, p[1], v[0], roofY, v[1], to[0], roofY, to[1]], 0, 1, 0);
    });
    // The inner edge of the parapet turns each corner 0.3 m in from both walls. At a very sharp corner that point
    // would be far away, so it is held closer and the parapet is thinner there.
    const inner = poly.map(function (v, i) {
      const w0 = walls[(i + n - 1) % n], w1 = walls[i], outward = w0.da * w1.db - w0.db * w1.da < 0;
      const k = 0.3 / Math.max(1 + w0.da * w1.da + w0.db * w1.db, outward ? 0.02 : 0.06);
      return [v[0] + (w0.db + w1.db) * k, v[1] - (w0.da + w1.da) * k];
    });
    walls.forEach(function (w, i) {
      const v = poly[i], to = poly[(i + 1) % n], vi = inner[i], ti = inner[(i + 1) % n];
      face(S.PLAIN, CAPSTONE, [v[0], top, v[1], to[0], top, to[1], ti[0], top, ti[1]], 0, 1, 0);
      face(S.PLAIN, CAPSTONE, [v[0], top, v[1], ti[0], top, ti[1], vi[0], top, vi[1]], 0, 1, 0);
      face(wall, paint, [vi[0], roofY, vi[1], ti[0], roofY, ti[1], ti[0], top, ti[1], vi[0], top, vi[1]], w.db, 0, -w.da);
    });

    // Things on the roof: a stair-head and some air units, each put where it stands clear of the parapet and of the others.
    if (!small && area >= 120) {
      const placed = [], want = 2 + Math.floor(chance(44) * 4);
      for (let k = 0; k < want; k++) for (let t = 0; t < 8; t++) {
        const hw = k ? 0.6 + 0.6 * chance(200 + k * 40) : 1.3, hd = k ? 0.5 + 0.4 * chance(201 + k * 40) : 1.6, tall = k ? 0.9 + 0.5 * chance(202 + k * 40) : 2.5;
        const a = a0 + (a1 - a0) * chance(210 + k * 40 + t * 2), b = b0 + (b1 - b0) * chance(211 + k * 40 + t * 2), ea = hw + 0.9, eb = hd + 0.9;
        const fits = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].every(function (c) { return inside(poly, a + c[0] * ea, b + c[1] * eb); })
          && !poly.some(function (p) { return Math.abs(p[0] - a) < ea && Math.abs(p[1] - b) < eb; })
          && !placed.some(function (o) { return Math.abs(o[0] - a) < o[2] + ea && Math.abs(o[1] - b) < o[3] + eb; });
        if (!fits) continue;
        box(S.PLAIN, k ? UNIT : HUT, a - hw, a + hw, roofY, roofY + tall, b - hd, b + hd, 'xXzZY');
        placed.push([a, b, hw, hd]);
        break;
      }
    }
    return true;
  }

  // Raises one building. Says false if its outline cannot be used.
  function raise(b) {
    // The outline, with repeated points dropped.
    const pts = [], raw = b && b.outline || [];
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i], last = pts[pts.length - 1];
      if (!p || !isFinite(p[0]) || !isFinite(p[1]) || (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.01)) continue;
      pts.push([+p[0], +p[1]]);
    }
    if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.01) pts.pop();
    if (pts.length < 3) return false;

    // Its middle, its size, and the direction its longest walls run. Angles are counted four times round,
    // so walls at right angles to each other all vote for the same direction.
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, area = 0, sx = 0, sz = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], r = pts[(i + 1) % pts.length], dx = r[0] - p[0], dz = r[1] - p[1], turn = Math.atan2(dz, dx) * 4;
      x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]);
      area += (p[0] - pts[0][0]) * (r[1] - pts[0][1]) - (r[0] - pts[0][0]) * (p[1] - pts[0][1]);
      sx += (dx * dx + dz * dz) * Math.cos(turn); sz += (dx * dx + dz * dz) * Math.sin(turn);
    }
    area = Math.abs(area) / 2;
    if (!(area > 1.5)) return false;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    seed = Math.imul(Math.round(cx * 100), 73856093) ^ Math.imul(Math.round(cz * 100), 19349663);
    panes = 0;

    // The building's own frame: a runs along its long side, b across it.
    let turn = Math.atan2(sz, sx) / 4, ux = Math.cos(turn), uz = Math.sin(turn), q, a0, a1, b0, b1;
    for (let go = 0; go < 2; go++) {
      q = pts.map(function (p) { return [(p[0] - cx) * ux + (p[1] - cz) * uz, -(p[0] - cx) * uz + (p[1] - cz) * ux]; });
      a0 = b0 = Infinity; a1 = b1 = -Infinity;
      q.forEach(function (p) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); b0 = Math.min(b0, p[1]); b1 = Math.max(b1, p[1]); });
      if (a1 - a0 >= b1 - b0) break;
      const was = ux; ux = -uz; uz = was;                                     // the long side was across: turn a quarter
    }
    const long = a1 - a0, short = b1 - b0;

    // Its rectangles. A shape that is not all right angles becomes the one rectangle that fits it best: drawn in
    // a little so it holds about the same floor area, and moved to sit over the middle of that area.
    let rects = split(q, area);
    if (!rects) {
      const fit = Math.sqrt(clamp(area / (long * short), 0.6, 1));
      let ma = 0, mb = 0, sum = 0;
      for (let i = 0; i < q.length; i++) {
        const p = q[i], r = q[(i + 1) % q.length], part = p[0] * r[1] - r[0] * p[1];
        ma += (p[0] + r[0]) * part; mb += (p[1] + r[1]) * part; sum += part * 3;
      }
      ma = clamp(ma / sum, a0 + long * fit / 2, a1 - long * fit / 2); mb = clamp(mb / sum, b0 + short * fit / 2, b1 - short * fit / 2);
      rects = [{ a0: ma - long * fit / 2, a1: ma + long * fit / 2, b0: mb - short * fit / 2, b1: mb + short * fit / 2 }];
    }

    // What kind of building it is, from its label or else its size.
    let kind = b.kind;
    const named = KINDS.indexOf(kind) >= 0;
    // A block, or a shop or civic building too big to sit under a pitched roof, is built as a town building instead.
    if (kind === 'block' || ((kind === 'shop' || kind === 'civic') && (short > 11 || area > 320))) return town(q, cx, cz, ux, uz, area, isFinite(b.levels) && b.levels > 0 ? +b.levels : 0);
    if (!named) {
      kind = area < 45 ? (area >= 18 && short >= 3 && long >= 4.8 ? 'garage' : 'shed')
        : area <= 260 ? 'house' : long > short * 1.6 && chance(1) < 0.75 ? 'barn' : 'shop';
    }
    const storeyed = kind === 'house' || kind === 'shop' || kind === 'civic';
    const given = isFinite(b.levels) && b.levels > 0 ? Math.min(+b.levels, 3) : 0;
    const m = rects[0], lies = m.a1 - m.a0 >= m.b1 - m.b0, span = lies ? m.b1 - m.b0 : m.a1 - m.a0;

    // Its materials, colours and sizes.
    look = { kind: kind, storey: STOREY, floors: 1, half: false, out: 0.35 + 0.15 * chance(2), wall: S.CLAPBOARD, paint: pick(PAINTS, 3), trim: WHITE,
      roof: S.SHINGLE, roofTint: pick(SHINGLES, 4), base: chance(5) < 0.5 ? S.STONE : S.PLAIN, door: pick(DOORS, 6), doorW: 0.95, doorH: 2.05, shut: null, attic: storeyed,
      gambrel: false, tall: 0, pitch: degrees(30 + 12 * chance(7)), win: { w: 0.9, h: 1.5, sill: 0.9, gap: 1.5 + 0.7 * chance(8), bars: true } };
    if (chance(9) < 0.2) { look.roof = S.METAL; look.roofTint = pick(METALS, 10); }
    if (kind === 'house') {
      const r = chance(11);
      look.floors = given ? Math.max(1, Math.floor(given)) : r < 0.6 ? 1 : 2;
      look.half = given ? given - Math.floor(given) >= 0.4 : r >= 0.3 && r < 0.6;
      if (look.half) look.pitch = degrees(36 + 6 * chance(7));
      if (chance(12) < 0.5) look.shut = pick(SHUTTERS, 13);
      if (chance(14) < 0.08) { look.wall = S.BRICK; look.paint = NATURAL; look.trim = null; }
    } else if (kind === 'shop' || kind === 'civic') {
      look.storey = 3;
      look.floors = given ? Math.max(1, Math.floor(given)) : chance(11) < 0.5 ? 1 : 2;
      look.pitch = degrees(kind === 'shop' ? 24 + 8 * chance(7) : 28 + 8 * chance(7));
      look.win = kind === 'shop' ? { w: 1, h: 1.6, sill: 0.9, gap: 1.6, bars: true } : { w: 1, h: 1.8, sill: 0.8, gap: 1.5, bars: true };
      if (chance(14) < (kind === 'shop' ? 0.45 : 0.6)) { look.wall = S.BRICK; look.paint = NATURAL; look.trim = null; }
      if (kind === 'civic') { look.doorW = 1.6; look.doorH = 2.3; }
    } else if (kind === 'barn') {
      look.wall = S.SIDING; look.paint = pick(BARNS, 3); look.base = S.STONE;
      look.trim = look.paint[0] > look.paint[2] * 2.5 ? WHITE : null;        // white trim on the red ones only
      if (chance(9) < 0.75) { look.roof = S.METAL; look.roofTint = pick(METALS, 10); } else { look.roof = S.SHINGLE; look.roofTint = pick(SHINGLES, 4); }
      look.gambrel = span >= 7 && chance(15) < 0.4;
      look.pitch = degrees(40 + 8 * chance(7));
      look.tall = look.gambrel ? 3.3 + 0.08 * Math.min(span, 14) : Math.min(4.2 + 0.1 * span, 6);
      look.door = [look.paint[0] * 0.8, look.paint[1] * 0.8, look.paint[2] * 0.8];
      look.win = { w: 0.7, h: 0.8, sill: 1.4, gap: 3.6, bars: true };
    } else if (kind === 'shed' || kind === 'garage') {
      if (chance(14) < (kind === 'shed' ? 0.6 : 0.3)) { look.wall = S.SIDING; look.paint = pick(BARNS, 3); look.trim = null; }
      look.pitch = degrees(26 + 9 * chance(7));
      look.tall = kind === 'shed' ? 2.3 : 2.7;
      look.base = S.PLAIN;
      look.win = kind === 'shed' ? { w: 0.6, h: 0.6, sill: 1.2, gap: 3, bars: true } : { w: 0.8, h: 1, sill: 1.1, gap: 3, bars: true };
      if (kind === 'shed') { look.doorW = 0.9; look.doorH = 1.85; look.door = look.trim ? look.door : OLDWOOD; } else look.door = WHITE;
    } else {                                                                  // a church
      const r = chance(14);
      look.paint = WHITE;
      if (r < 0.15) { look.wall = S.STONE; look.paint = NATURAL; look.trim = null; } else if (r < 0.3) { look.wall = S.BRICK; look.paint = NATURAL; look.trim = null; }
      look.pitch = degrees(45 + 5 * chance(7));
      look.tall = 5 + 0.06 * span;
      look.base = S.STONE;
      look.doorW = 1.5; look.doorH = 2.4;
      look.win = { w: 0.8, h: 2.8, sill: 1.2, gap: 2, bars: true };
    }
    look.frame = WHITE;                                                       // window and door frames are white on every building
    look.edge = look.trim || (look.wall === S.SIDING ? OLDWOOD : WHITE);      // the boards along the edges of the roof
    look.baseTint = look.base === S.STONE ? NATURAL : CONCRETE;
    look.win.edge = look.shut ? 1 : 0.65;
    function tall(floors, half) { return look.tall || floors * look.storey + (half ? 1.25 : 0.3); }

    // The way to the road, in the building's own frame.
    let road = world.facing ? world.facing(cx, cz) : null, fa = 0, fb = 0;
    if (road && isFinite(road[0]) && isFinite(road[1]) && Math.hypot(road[0], road[1]) > 0.01) { fa = road[0] * ux + road[1] * uz; fb = -road[0] * uz + road[1] * ux; } else road = null;

    // A wing: a rectangle with a roof. (a, b) is its middle and (ea, eb) the way its ridge runs, in the building's
    // frame. L is its length along the ridge, W its width, H the height of its walls, t the pitch of its roof.
    // A 'shed' roof slopes one way only, down toward the wing's own z; H is then the height of its low wall.
    function wing(a, b2, ea, eb, L, W, H, roof, t) {
      const w = { a: a, b: b2, ea: ea, eb: eb, L: L, W: W, H: H, roof: roof, t: t, rake0: 0.25, rake1: 0.25, eaves: [null, null], floors: 1, half: false };
      w.ha = Math.abs(ea) * L / 2 + Math.abs(eb) * W / 2;
      w.hb = Math.abs(eb) * L / 2 + Math.abs(ea) * W / 2;
      if (roof === 'gambrel') { w.t = 1.9; w.t2 = 0.5; w.zb = W * 0.28; w.yb = H + (W / 2 - w.zb) * w.t; w.rise = w.yb - H + w.zb * w.t2; }
      else w.rise = (roof === 'shed' ? W : W / 2) * t;
      w.thick = Math.min(0.15 * Math.hypot(1, w.t), 0.24);
      w.top = H + w.rise + w.thick;
      // The height of the underside of the roof above a point `z` across the wing.
      w.under = function (z) {
        if (roof === 'shed') return H + (W / 2 - z) * t;
        const from = Math.abs(z);
        if (roof === 'gambrel' && from < w.zb) return w.yb + (w.zb - from) * w.t2;
        return H + (W / 2 - from) * w.t;
      };
      return w;
    }

    // The main wing, with its ridge along its long side. A church is turned so its far end is the one nearest the road.
    let ea = lies ? 1 : 0, eb = lies ? 0 : 1;
    if (!road) { const way = chance(16) < 0.5 ? 1 : -1; fa = (kind === 'church' ? ea : -eb) * way; fb = (kind === 'church' ? eb : ea) * way; }
    if (kind === 'church' && ea * fa + eb * fb < 0) { ea = -ea; eb = -eb; }
    const main = wing((m.a0 + m.a1) / 2, (m.b0 + m.b1) / 2, ea, eb, lies ? m.a1 - m.a0 : m.b1 - m.b0, span, tall(look.floors, look.half), look.gambrel ? 'gambrel' : 'gable', look.pitch);
    main.core = m; main.floors = storeyed ? look.floors : 1; main.half = look.half;
    const blocks = [main];

    // A further wing for a leftover rectangle `r`, set against the wing `P` it touches. `o` says which way it lies from P.
    function attach(r, P, o, n) {
      const c = P ? P.core : r, across0 = o.oa ? r.b1 - r.b0 : r.a1 - r.a0, deep = o.oa ? r.a1 - r.a0 : r.b1 - r.b0;
      const whole = !!P && o.shared > across0 - 0.05;                         // all of its inner side lies against P
      let ra0 = r.a0, ra1 = r.a1, rb0 = r.b0, rb1 = r.b1, flushLow = false, flushHigh = false;
      if (whole) {
        // A side that carries straight on from a side of P is set in a hair, so the two walls do not flicker.
        flushLow = Math.abs(o.oa ? r.b0 - c.b0 : r.a0 - c.a0) < 0.05; flushHigh = Math.abs(o.oa ? r.b1 - c.b1 : r.a1 - c.a1) < 0.05;
        if (o.oa) { if (flushLow) rb0 += 0.03; if (flushHigh) rb1 -= 0.03; } else { if (flushLow) ra0 += 0.03; if (flushHigh) ra1 -= 0.03; }
      }
      const ma = (ra0 + ra1) / 2, mb = (rb0 + rb1) / 2, across = o.oa ? rb1 - rb0 : ra1 - ra0;
      // Wings are often a floor lower than the house they are built onto.
      let floors = P ? P.floors : main.floors, half = P ? P.half : main.half, H;
      if (storeyed) {
        if (half && chance(60 + n * 7) < 0.6) half = false; else if (!half && floors > 1 && chance(61 + n * 7) < 0.5) floors--;
        H = tall(floors, half);
      } else { floors = 1; half = false; H = clamp((P && P.roof !== 'shed' ? P.H : main.H) * 0.72, 2.3, 3.4); }
      let t = look.gambrel ? degrees(35) : look.pitch, w;
      const lower = function (width) {                                        // keeps this ridge below the ridge of P
        if (!P || P.roof === 'shed') return;
        const most = P.H + P.rise - 0.3 - H;
        if (width / 2 * t > most) t = Math.max(0.32, most / (width / 2));
      };
      if (!whole) {
        // It only touches along part of a wall, or touches nothing: it stands as a building of its own.
        const flat = ra1 - ra0 >= rb1 - rb0;
        lower(flat ? rb1 - rb0 : ra1 - ra0);
        w = wing(ma, mb, flat ? 1 : 0, flat ? 0 : 1, flat ? ra1 - ra0 : rb1 - rb0, flat ? rb1 - rb0 : ra1 - ra0, H, 'gable', t);
      } else if (deep < across * 0.45 && deep <= 3.6 && P.roof !== 'shed' && P.H >= 3) {
        // Wide and shallow: a lean-to, its roof sloping away from the wall it leans on.
        const wide = deep + 0.3, high = Math.min(P.H - 0.4, 3.25);
        t = clamp((high - 2.25) / wide, 0.14, 0.47);
        w = wing(ma - o.oa * 0.15, mb - o.ob * 0.15, o.ob, -o.oa, across, wide, high - wide * t, 'shed', t);
        w.rake0 = w.rake1 = 0.2; floors = 1; half = false;
      } else if (deep < across * 0.45) {
        // Wide and deep: a roof of its own beside the main one, ridge the same way.
        lower(deep + 0.3);
        w = wing(ma - o.oa * 0.15, mb - o.ob * 0.15, o.ob, -o.oa, across, deep + 0.3, H, 'gable', t);
        w.eaves[1] = [0, 0];                                                  // no eave on the side buried in P
      } else {
        // A cross-gable: its ridge runs out from P, and it reaches into P far enough for its ridge to meet P's roof.
        lower(across);
        let reach = 0.3;
        if (Math.abs(P.ea * o.oa + P.eb * o.ob) < 0.5 && P.roof !== 'shed') {
          const ridge = H + across / 2 * t;
          while (reach < P.W / 2 && P.under(P.W / 2 - reach) < ridge + 0.35) reach += 0.25;
          reach = Math.min(reach, P.W / 2);
        }
        w = wing(ma - o.oa * reach / 2, mb - o.ob * reach / 2, o.oa, o.ob, deep + reach, across, H, 'gable', t);
        w.rake0 = 0;
        // On a side that carries on from the end of P, the eave stops where P begins instead of running along P's gable.
        const plusHigh = o.oa === 1 || o.ob === -1, part = [-w.L / 2 + reach, w.L / 2 + 0.25];
        if (plusHigh ? flushHigh : flushLow) w.eaves[0] = part;
        if (plusHigh ? flushLow : flushHigh) w.eaves[1] = part;
      }
      w.core = r; w.floors = floors; w.half = half;
      return w;
    }
    const waiting = rects.slice(1);
    for (let n = 0; waiting.length; n++) {
      let found = null;
      for (let i = 0; i < waiting.length && !found; i++) {
        blocks.forEach(function (P) { const o = touch(waiting[i], P.core); if (o && (!found || o.shared > found.o.shared + 1e-6)) found = { i: i, P: P, o: o }; });
      }
      if (!found) found = { i: 0, P: null, o: { oa: 1, ob: 0, shared: 0 } };
      blocks.push(attach(waiting[found.i], found.P, found.o, n));
      waiting.splice(found.i, 1);
    }

    // A church tower stands at the road end of the main wing. It is listed with the wings so no window is put behind it.
    let tower = null;
    if (kind === 'church') {
      const s = clamp(main.W * 0.42, 2.4, 4), mid = main.L / 2 + 0.3 - s / 2;
      tower = { a: main.a + mid * main.ea, b: main.b + mid * main.eb, ha: s / 2, hb: s / 2, top: 99, ghost: true, s: s, mid: mid };
      blocks.push(tower);
    }

    // The floor sits a little above the highest ground under the building, and the foundation goes down
    // past the lowest ground under and just around it, so nothing floats on a slope.
    let high = -Infinity, low = Infinity;
    function feel(a, b2, both) { const h = height(cx + a * ux - b2 * uz, cz + a * uz + b2 * ux); if (both) high = Math.max(high, h); low = Math.min(low, h); }
    q.forEach(function (p) { feel(p[0], p[1], true); });
    blocks.forEach(function (w) {
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { feel(w.a + i * w.ha, w.b + j * w.hb, true); feel(w.a + i * (w.ha + 3.6), w.b + j * (w.hb + 3.6), false); }
    });
    const floor = high + 0.4, B = { x: cx, y: floor, z: cz, c: ux, s: uz };
    base = low - 0.6 - floor;

    // The four walls of each wing: where each starts, which way it runs, and how high its top is along it.
    blocks.forEach(function (w) {
      if (w.ghost) return;
      const L = w.L, W = w.W;
      w.frame = within(B, w.a, 0, w.b, w.ea, w.eb);
      w.walls = [];
      function add(ox, oz, dx, dz, len, end, across) {
        const wall = { w: w, len: len, end: end, frame: within(w.frame, ox, 0, oz, dx, dz), bends: [], cover: [], doors: [], ground: null };
        wall.top = function (x) { return w.under(across(x)); };
        wall.sa = w.a + ox * w.ea - oz * w.eb; wall.sb = w.b + ox * w.eb + oz * w.ea;
        wall.da = dx * w.ea - dz * w.eb; wall.db = dx * w.eb + dz * w.ea;
        wall.na = -wall.db; wall.nb = wall.da;
        if (end && w.roof !== 'shed') wall.bends.push(W / 2);
        if (end && w.roof === 'gambrel') { wall.bends.unshift(W / 2 + w.zb); wall.bends.push(W / 2 - w.zb); }
        wall.slots = spread(len, look.win.w, look.win.gap, look.win.edge);
        w.walls.push(wall);
      }
      add(-L / 2, W / 2, 1, 0, L, false, function () { return W / 2; });
      add(L / 2, W / 2, 0, -1, W, true, function (x) { return W / 2 - x; });
      add(L / 2, -W / 2, -1, 0, L, false, function () { return -W / 2; });
      add(-L / 2, -W / 2, 0, 1, W, true, function (x) { return x - W / 2; });
    });
    // Which stretch of each wall is hidden inside another wing, and up to what height.
    blocks.forEach(function (w) {
      if (w.ghost) return;
      w.walls.forEach(function (wall) {
        blocks.forEach(function (o) {
          if (o === w) return;
          const flat = Math.abs(wall.da) > 0.5, line = flat ? wall.sb : wall.sa, probe = line + 0.1 * (flat ? wall.nb : wall.na);
          const lo = flat ? o.b - o.hb : o.a - o.ha, hi = flat ? o.b + o.hb : o.a + o.ha;
          if (!((line > lo + 0.01 && line < hi - 0.01) || (probe > lo && probe < hi))) return;
          const along = ((flat ? o.a : o.b) - (flat ? wall.sa : wall.sb)) * (flat ? wall.da : wall.db), half = flat ? o.ha : o.hb;
          const s0 = Math.max(0, along - half), s1 = Math.min(wall.len, along + half);
          if (s1 - s0 > 0.01) wall.cover.push({ s0: s0, s1: s1, top: o.top });
        });
      });
    });
    // The stretches of a wall open to the air at a height, kept a little clear of the wings that meet it.
    function open(wall, y) {
      let runs = [[0, wall.len]];
      wall.cover.forEach(function (c) {
        if (c.top < y - 0.2) return;
        const next = [];
        runs.forEach(function (r) {
          if (c.s1 + 0.25 <= r[0] || c.s0 - 0.25 >= r[1]) { next.push(r); return; }
          if (c.s0 - 0.25 > r[0]) next.push([r[0], c.s0 - 0.25]);
          if (c.s1 + 0.25 < r[1]) next.push([c.s1 + 0.25, r[1]]);
        });
        runs = next;
      });
      return runs;
    }
    function clear(wall, from, to, y) { return open(wall, y).some(function (r) { return r[0] <= from && r[1] >= to; }); }
    function buried(wall, x) { return wall.cover.some(function (c) { return c.s0 - 0.01 <= x && x <= c.s1 + 0.01 && c.top >= wall.top(x) - 0.5; }); }

    // The front: the wall that looks most squarely at the road and has room for the door.
    const need = kind === 'garage' ? 3.2 : kind === 'barn' ? 4 : kind === 'shed' ? 1.6 : look.doorW + 1.3;
    let front = null, best = -Infinity;
    blocks.forEach(function (w) {
      if (w.ghost || w.roof === 'shed' || kind === 'church') return;
      w.walls.forEach(function (wall) {
        let run = null;
        open(wall, 1).forEach(function (r) { if (!run || r[1] - r[0] > run[1] - run[0]) run = r; });
        if (!run || run[1] - run[0] < need) return;
        const score = wall.na * fa + wall.nb * fb - (w === main ? 0 : 0.4) + (wall.end ? 0 : 0.05);
        if (score > best) { best = score; front = wall; front.run = run; }
      });
    });
    let porch = null;
    if (front) {
      const run = front.run, mid = (run[0] + run[1]) / 2, room = run[1] - run[0];
      if (kind === 'garage') {
        const two = room >= 6.6, dw = two ? 2.6 : Math.min(2.6, room - 0.7);
        (two ? [-1.55, 1.55] : [0]).forEach(function (off) { front.doors.push({ x: mid + off, w: dw, h: 2.1, type: 'garage' }); });
        front.slots = [];
      } else if (kind === 'barn') {
        const dw = Math.min(3.4, room - 1.2), dh = Math.min(3.4, front.w.H - 0.45);
        front.doors.push({ x: mid, w: dw, h: dh, type: 'barn' });
        // Many barns have a second door straight through on the far side.
        const back = front.w.walls[(front.w.walls.indexOf(front) + 2) % 4];
        if (chance(17) < 0.5 && clear(back, back.len - mid - dw / 2 - 0.4, back.len - mid + dw / 2 + 0.4, 1)) back.doors.push({ x: back.len - mid, w: dw, h: dh, type: 'barn' });
      } else {
        // A shop has a row of big windows along the ground floor of its front.
        if (kind === 'shop') front.ground = { w: 1.9, h: 1.9, sill: 0.45, slots: spread(front.len, 1.9, 0.8, 0.5) };
        const dw = look.doorW, slots = front.ground ? front.ground.slots : front.slots;
        let x = mid, far = Infinity;
        slots.forEach(function (s) { if (s - dw / 2 - 0.45 >= run[0] && s + dw / 2 + 0.45 <= run[1] && Math.abs(s - mid) < far) { far = Math.abs(s - mid); x = s; } });
        front.doors.push({ x: x, w: dw, h: look.doorH, type: 'door' });
        // About half the houses, and some shops and halls, have a porch across the front, or just across the door.
        const want = kind === 'house' ? 0.5 : kind === 'shop' ? 0.3 : kind === 'civic' ? 0.4 : 0;
        if (chance(18) < want && front.w.H >= 2.9) {
          const reach = chance(19) < 0.45 && room <= 13 ? 99 : 2.2 + 1.6 * chance(20);
          const p0 = Math.max(run[0] + 0.15, x - reach), p1 = Math.min(run[1] - 0.15, x + reach);
          // Three to five posts, set so none stands in front of the door.
          let posts = 0, gap = 0.6;
          [4, 5, 3].forEach(function (n) {
            let near = Infinity;
            for (let i = 0; i < n; i++) near = Math.min(near, Math.abs(p0 + 0.1 + (p1 - p0 - 0.2) * i / (n - 1) - x));
            if ((p1 - p0) / (n - 1) >= 1.2 && (p1 - p0) / (n - 1) <= 3.6 && near > gap + (posts ? 0.3 : 0)) { posts = n; gap = near; }
          });
          if (posts && p1 - p0 >= 3) porch = { p0: p0, p1: p1, posts: posts, x: x, deep: 1.8 + 0.6 * chance(21) };
        }
      }
    }

    // Now draw it. First the walls of every wing, with their trim, windows and doors.
    function windowsOn(wall) {
      const w = wall.w, win = look.win;
      for (let k = 0; k < w.floors; k++) {
        const g = !k && wall.ground ? wall.ground : win, y = k * look.storey + g.sill, hw = g.w / 2;
        (g.slots || wall.slots).forEach(function (x) {
          if (!k && wall.doors.some(function (d) { return Math.abs(x - d.x) < d.w / 2 + hw + 0.35; })) return;
          const room = Math.min(wall.top(x - hw - 0.1), wall.top(x + hw + 0.1)) - 0.3 - y;
          let h = g.h;
          if (room < h) { if (k || room < h * 0.6) return; h = room; }
          const shut = g === win ? look.shut : null, side = hw + (shut ? 0.8 : 0.35);       // room for the frame, and for shutters if it has them
          if (!clear(wall, x - side, x + side, y)) return;
          windowAt(x, y, g.w, h, shut, win.bars);
        });
      }
      if (!wall.end || w.roof === 'shed') return;
      const mid = wall.len / 2;
      if (kind === 'barn') {
        // A hay door high in the gable.
        const y = Math.max(3.3, w.H - 0.9);
        if (wall.top(mid - 0.85) >= y + 1.7 && clear(wall, mid - 1, mid + 1, y) && !wall.doors.length) {
          box(S.PLAIN, look.door, mid - 0.6, mid + 0.6, y, y + 1.4, 0, 0.03, 'Z');
          surround(mid - 0.6, mid + 0.6, y, y + 1.4, 0.1, 0.05, true);
        }
        return;
      }
      if (!look.attic) return;
      // The gable: real windows where the upper floor is tucked under the roof, else one small attic window.
      const y = w.floors * look.storey + 0.75;
      let made = 0;
      if (w.half) (wall.slots.length ? wall.slots : [mid]).forEach(function (x) {
        if (Math.min(wall.top(x - 0.55), wall.top(x + 0.55)) < y + 1.5 || !clear(wall, x - 0.8, x + 0.8, y)) return;
        const wide = Math.min(wall.top(x - 1.02), wall.top(x + 1.02)) >= y + 1.4;
        windowAt(x, y, 0.85, 1.2, wide ? look.shut : null, win.bars);
        made++;
      });
      const ya = w.H + 0.35;
      if (!made && wall.top(mid - 0.5) >= ya + 1.2 && clear(wall, mid - 0.7, mid + 0.7, ya)) windowAt(mid, ya, 0.7, 0.9, null, win.bars);
    }

    blocks.forEach(function (w) {
      if (w.ghost) return;
      w.walls.forEach(function (wall, i) {
        f = wall.frame;
        const len = wall.len, h0 = wall.top(0), h1 = wall.top(len);
        // The wall with its gable, and the foundation under it.
        const pts = [0, 0, 0, len, 0, 0, len, h1, 0];
        wall.bends.forEach(function (x) { pts.push(x, wall.top(x), 0); });
        pts.push(0, h0, 0);
        face(look.wall, look.paint, pts, 0, 0, 1);
        face(look.base, look.baseTint, [0, base, 0, len, base, 0, len, 0, 0, 0, 0, 0], 0, 0, 1);
        if (look.trim) {
          // Corner boards. Each wraps a hair round its corner, so the two that meet there close up; but not where
          // the wall round the corner is inside another wing and has no board to meet.
          const before = w.walls[(i + 3) % 4], after = w.walls[(i + 1) % 4];
          if (!buried(wall, 0)) { const bare = buried(before, before.len); boardAt(bare ? 0 : -0.03, 0.12, h0, bare); }
          if (!buried(wall, len)) { const bare = buried(after, 0); boardAt(bare ? len : len + 0.03, len - 0.12, h1, bare); }
          // The board under the eaves, and the boards that follow the roof up each gable.
          if (!wall.end && len > 0.5) box(S.PLAIN, look.trim, 0.12, len - 0.12, h0 - 0.2, h0, 0, 0.03, 'Zy');
          if (wall.end) {
            const xs = [len].concat(wall.bends, [0]);
            for (let i = 0; i + 1 < xs.length; i++) {
              face(S.PLAIN, look.trim, [xs[i + 1], wall.top(xs[i + 1]) - 0.2, 0.03, xs[i], wall.top(xs[i]) - 0.2, 0.03, xs[i], wall.top(xs[i]), 0.03, xs[i + 1], wall.top(xs[i + 1]), 0.03], 0, 0, 1);
            }
          }
        }
        windowsOn(wall);
        wall.doors.forEach(function (d) {
          if (d.type === 'barn') barnDoorAt(d.x, d.w, d.h, len);
          else if (d.type === 'garage') {
            doorAt(d.x, d.w, d.h, look.door, false, false);
            if (!small) for (let k = 1; k < 4; k++) box(S.PLAIN, STEP, d.x - d.w / 2 + 0.04, d.x + d.w / 2 - 0.04, d.h * k / 4 - 0.012, d.h * k / 4 + 0.012, 0, 0.035, 'Z');
          } else {
            doorAt(d.x, d.w, d.h, look.door, kind !== 'shed' && chance(22) < 0.6, d.w > 1.2);
            if (!porch) stepsAt(d.x, d.w + 0.5, 0, 0, STEP);
          }
        });
        // A shop's sign board, above its big windows.
        if (wall === front && wall.ground) box(S.PLAIN, pick(SIGNS, 23), front.run[0] + 0.3, front.run[1] - 0.3, 2.47, 2.9, 0, 0.07, 'ZYyxX');
      });
    });

    // The roofs. A gable or gambrel roof is two slabs that meet at the ridge; a lean-to has one.
    blocks.forEach(function (w) {
      if (w.ghost) return;
      f = w.frame;
      const out = w.roof === 'shed' ? Math.min(look.out, 0.3) : look.out, from = -w.L / 2 - w.rake0, to = w.L / 2 + w.rake1;
      if (w.roof === 'shed') { slab(look.roof, look.roofTint, look.edge, [[w.W / 2 + out, w.H - out * w.t], [-w.W / 2, w.H + w.rise]], 1, [[from, to]], w.thick, true); return; }
      [1, -1].forEach(function (side, i) {
        const pts = [[w.W / 2 + out, w.H - out * w.t]], spans = [];
        if (w.eaves[i]) { spans.push(w.eaves[i]); pts.push([w.W / 2, w.H]); }
        if (w.roof === 'gambrel') { spans.push([from, to]); pts.push([w.zb, w.yb]); }
        spans.push([from, to]); pts.push([0, w.H + w.rise]);
        slab(look.roof, look.roofTint, look.edge, pts, side, spans, w.thick);
      });
    });

    // The porch: a deck on a base, posts, a low roof hung off the wall, rails between the posts, and steps.
    if (porch) {
      f = front.frame;
      const p0 = porch.p0, p1 = porch.p1, deep = porch.deep, deck = -0.05, yt = Math.min(front.w.H - 0.3, 3.2), t = degrees(9 + 4 * chance(24)), n = porch.posts;
      box(S.PLAIN, DECK, p0, p1, deck - 0.15, deck, 0, deep, 'YyZxX');
      box(look.base, look.baseTint, p0 + 0.1, p1 - 0.1, base, deck - 0.15, 0, deep - 0.1, 'ZxX');
      slab(look.roof, look.roofTint, look.edge, [[deep + 0.3, yt - (deep + 0.3) * t], [0, yt]], 1, [[p0 - 0.2, p1 + 0.2]], 0.12, true);
      for (let i = 0; i < n; i++) {
        const x = p0 + 0.1 + (p1 - p0 - 0.2) * i / (n - 1);
        box(S.PLAIN, WHITE, x - 0.07, x + 0.07, deck, yt - (deep - 0.24) * t, deep - 0.24, deep - 0.1, 'xXzZ');
        if (small) continue;
        const next = p0 + 0.1 + (p1 - p0 - 0.2) * (i + 1) / (n - 1);
        if (i + 1 < n && !(x < porch.x && next > porch.x)) [0.12, 0.82].forEach(function (y) { box(S.PLAIN, WHITE, x + 0.07, next - 0.07, y, y + 0.06, deep - 0.2, deep - 0.14, 'YyZz'); });
        if (!i || i === n - 1) [0.12, 0.82].forEach(function (y) { box(S.PLAIN, WHITE, x - 0.03, x + 0.03, y, y + 0.06, 0, deep - 0.24, 'YyxX'); });
      }
      stepsAt(porch.x, Math.min(1.5, (p1 - p0 - 0.2) / (n - 1) - 0.2), deep, deck, DECK);
    }

    // Chimneys on houses, and on some shops and halls: near the ridge, toward an end or the middle of the main wing.
    if (main.W >= 3.2 && (kind === 'house' || (kind !== 'church' && storeyed && chance(25) < 0.45))) {
      f = main.frame;
      const two = kind === 'house' && main.L >= 9 && chance(26) < 0.3, z = (chance(27) < 0.5 ? 1 : -1) * Math.min(0.45 + 0.35 * chance(28), main.W / 2 - 0.7);
      const end = Math.max(0, main.L / 2 - 1 - 0.8 * chance(29));
      if (two) { chimneyAt(main, end, z); chimneyAt(main, -end, z); }
      else chimneyAt(main, kind !== 'house' || chance(30) < 0.6 ? (chance(31) < 0.5 ? end : -end) : (chance(31) - 0.5) * main.L * 0.3, z);   // only a house has one in the middle, where a hall may have its cupola
    }
    // A cupola on some barns and halls; a pair of roof vents on other barns.
    if ((kind === 'barn' || kind === 'civic') && main.W >= 5) {
      f = main.frame;
      const r = chance(32);
      if (r < 0.35) turretAt(main, 0, clamp(main.W * 0.09, 0.55, 0.9), 1.5, true);
      else if (kind === 'barn' && r < 0.65) { turretAt(main, main.L * 0.22, 0.3, 0.55, false); turretAt(main, -main.L * 0.22, 0.3, 0.55, false); }
    }
    // The steeple: a square tower, an open belfry with dark slats, and a spire. The church door is in the tower.
    if (tower) {
      const h = tower.s / 2, T = within(main.frame, tower.mid, 0, 0, 0, -1), yt = main.H + main.rise + 1.4, hb = h - 0.3, yb = yt + 0.15 + 2.2;
      f = T;
      box(look.wall, look.paint, -h, h, 0, yt, -h, h, 'xXzZ');
      box(look.base, look.baseTint, -h, h, base, 0, -h, h, 'xXzZ');
      box(S.PLAIN, WHITE, -h - 0.1, h + 0.1, yt, yt + 0.15, -h - 0.1, h + 0.1, 'xXzZYy');
      box(look.wall, look.paint, -hb, hb, yt + 0.15, yb, -hb, hb, 'xXzZ');
      box(S.PLAIN, DARK, -hb * 0.55, hb * 0.55, yt + 0.6, yb - 0.35, -hb - 0.03, hb + 0.03, 'zZ');
      box(S.PLAIN, DARK, -hb - 0.03, hb + 0.03, yt + 0.6, yb - 0.35, -hb * 0.55, hb * 0.55, 'xX');
      box(S.PLAIN, WHITE, -hb - 0.15, hb + 0.15, yb, yb + 0.12, -hb - 0.15, hb + 0.15, 'xXzZy');
      spire(look.roof, look.roofTint, 0, 0, hb + 0.15, yb + 0.12, yb + 0.12 + tower.s * 2.2);
      f = within(T, 0, 0, h, 1, 0);
      doorAt(0, look.doorW, look.doorH, look.door, false, true);
      windowAt(0, 3.5, 0.7, 1.3, null, true);
      stepsAt(0, look.doorW + 0.7, 0, 0, STEP);
    }
    return true;
  }

  let count = 0;
  (world.buildings || []).forEach(function (b) { if (raise(b)) count++; });

  // Each list is copied out at its true length. The corner numbers are 16-bit when they all fit, as three.js would choose.
  function numbers(l, size) { return new THREE.Float32BufferAttribute(l.a.subarray(0, l.n), size); }
  function corners(l, most) { return new (most > 65535 ? THREE.Uint32BufferAttribute : THREE.Uint16BufferAttribute)(l.a.subarray(0, l.n), 1); }
  const solid = new THREE.BufferGeometry();
  solid.setAttribute('position', numbers(at, 3));
  solid.setAttribute('normal', numbers(up, 3));
  solid.setAttribute('uv', numbers(uv, 2));
  solid.setAttribute('layer', numbers(layer, 1));
  solid.setAttribute('tint', numbers(tint, 3));
  solid.setIndex(corners(order, at.n / 3));
  const glass = new THREE.BufferGeometry();
  glass.setAttribute('position', numbers(paneAt, 3));
  glass.setAttribute('normal', numbers(paneUp, 3));
  glass.setAttribute('lit', numbers(paneLit, 1));
  glass.setIndex(corners(paneOrder, paneAt.n / 3));
  if (count) { solid.computeBoundingSphere(); glass.computeBoundingSphere(); }
  return { solid: solid, glass: glass, count: count };
}
