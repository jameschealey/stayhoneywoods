// map-life.js: moving life for the Hudson Valley map. Cars on the roads, trains on the
// railway lines, boats on the Hudson and a flock of birds.
//
// World: kilometres, x east, z SOUTH, y up. Everything is drawn at "toy" scale.
// Every model is built with its nose along local +X, up along +Y and its right-hand side
// along +Z. A model travelling in ground direction (dx, dz) is turned so local +X lies on
// (dx, dz); that is the same as rotation.y = atan2(-dz, dx). See setMatrix().

const TAU = Math.PI * 2;
const CAR_SPEED = [0.09, 0.07, 0.05, 0.035];   // km per second by road kind (sped up to read from the air)
const CAR_COLOURS = [0xf2f0ea, 0xf2f0ea, 0xf2f0ea, 0xb9bec4, 0xb9bec4, 0xb9bec4, 0x1d1f22, 0x1d1f22,
  0x24375c, 0x24375c, 0xa8322a, 0xcbb892, 0xcbb892, 0xe3a83a];
const LANE = 0.008;            // cars keep this far to the right of the road's line
const CELL = 2;                // size of one road bucket, km
const TRAIN_SPEED = 0.10;
const TRAIN_BRAKE = 0.012;     // km per second per second, for easing in and out of the ends
const PITCH = 0.09;            // distance between one rail vehicle's centre and the next
const TRAIN_LENGTH = PITCH * 6;

// ---------- small maths helpers ----------

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// Turns an angle a fraction k of the way toward another, the short way round.
function easeAngle(from, to, k) {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return from + d * k;
}

// Writes one instance matrix straight into the instance buffer (no Object3D needed).
// (fx, fz) is the unit direction of travel: local +X goes along it, +Z to its right.
// (cr, sr) is the cosine and sine of a roll about the forward axis (1, 0 for none).
function setMatrix(a, o, x, y, z, fx, fz, sx, sy, sz, cr, sr) {
  a[o] = fx * sx;            a[o + 1] = 0;            a[o + 2] = fz * sx;            a[o + 3] = 0;
  a[o + 4] = fz * sr * sy;   a[o + 5] = cr * sy;      a[o + 6] = -fx * sr * sy;      a[o + 7] = 0;
  a[o + 8] = -fz * cr * sz;  a[o + 9] = sr * sz;      a[o + 10] = fx * cr * sz;      a[o + 11] = 0;
  a[o + 12] = x;             a[o + 13] = y;           a[o + 14] = z;                 a[o + 15] = 1;
}

// Shrinks an instance to nothing, which hides it.
function hideInstance(a, o) { a.fill(0, o, o + 15); a[o + 15] = 1; }

// ---------- paths (rail lines and the river): points plus distance along the line ----------

function makePath(points) {
  const n = points.length, x = new Float32Array(n), z = new Float32Array(n), d = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = points[i][0]; z[i] = points[i][1];
    if (i) d[i] = d[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
  }
  return { n, x, z, d, length: n ? d[n - 1] : 0 };
}

// The point at a distance along a path. The answer is left in atX, atZ so nothing is allocated.
let atX = 0, atZ = 0;
function samplePath(path, dist) {
  const d = path.d;
  let lo = 0, hi = path.n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (d[mid] <= dist) lo = mid; else hi = mid; }
  const span = d[hi] - d[lo], t = span > 0 ? clamp((dist - d[lo]) / span, 0, 1) : 0;
  atX = path.x[lo] + (path.x[hi] - path.x[lo]) * t;
  atZ = path.z[lo] + (path.z[hi] - path.z[lo]) * t;
}

function farFrom(path, x, z, min) {
  for (let i = 0; i < path.n; i++) if (Math.hypot(path.x[i] - x, path.z[i] - z) < min) return false;
  return true;
}

// ---------- model building: coloured boxes and triangles gathered into material slots ----------

function newShape(tint) { return { tint, slots: [[], [], []] }; }

function vertex(shape, slot, x, y, z, alpha) {
  shape.slots[slot].push(x, y, z, shape.tint.r, shape.tint.g, shape.tint.b, alpha);
}

// One triangle; a, b, c are [x, y, z, alpha] (alpha only matters in the see-through wake).
function tri(shape, slot, hex, a, b, c) {
  shape.tint.setHex(hex);
  for (const p of [a, b, c]) vertex(shape, slot, p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]);
}

// A box given by its centre in x and z, its BOTTOM in y, and its three sizes.
const BOX_FACES = [1, 3, 7, 5, 0, 4, 6, 2, 2, 6, 7, 3, 0, 1, 5, 4, 4, 5, 7, 6, 0, 2, 3, 1];
function box(shape, slot, hex, x, bottom, z, lx, ly, lz) {
  shape.tint.setHex(hex);
  const corner = (k) => vertex(shape, slot, x + (k & 1 ? 0.5 : -0.5) * lx, bottom + (k & 2 ? ly : 0), z + (k & 4 ? 0.5 : -0.5) * lz, 1);
  for (let f = 0; f < 24; f += 4) {
    const a = BOX_FACES[f], b = BOX_FACES[f + 1], c = BOX_FACES[f + 2], d = BOX_FACES[f + 3];
    corner(a); corner(b); corner(c); corner(a); corner(c); corner(d);
  }
}

// Turns a shape into a geometry with one group per material slot.
function finish(THREE, shape) {
  const all = shape.slots.flat(), n = all.length / 7;
  const position = new Float32Array(n * 3), colour = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    position.set(all.slice(i * 7, i * 7 + 3), i * 3);
    colour.set(all.slice(i * 7 + 3, i * 7 + 7), i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 4));
  let start = 0;
  shape.slots.forEach((list, slot) => { if (list.length) geometry.addGroup(start, list.length / 7, slot); start += list.length / 7; });
  geometry.computeVertexNormals();
  return geometry;
}

// Shared materials and the helper that makes an instanced mesh with every instance hidden.
function makeKit(THREE, group, lift) {
  const solid = (extra) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.75, metalness: 0.1 }, extra));
  const soft = { vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 };
  return {
    lift,
    tint: new THREE.Color(),
    paint: solid({ vertexColors: true }),                                   // bodywork
    cloth: solid(soft),                                                     // boats, sails and birds (seen from both sides)
    foam: solid(Object.assign({ transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, soft)),
    warm: solid({ color: 0xfff2d6, emissive: 0xffdfa8 }),                   // headlights and boat lights
    red: solid({ color: 0x7a1a14, emissive: 0xff3020 }),                    // tail lights
    windows: solid({ color: 0x232a33, emissive: 0xffd28a }),                // train windows
    instanced(name, shape, materials, count) {
      const mesh = new THREE.InstancedMesh(finish(THREE, shape), materials, count);
      mesh.name = name;
      mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < count; i++) hideInstance(mesh.instanceMatrix.array, i * 16);
      group.add(mesh);
      return mesh;
    },
  };
}

// ---------- roads: flat arrays, junctions and a grid of buckets ----------

// Packs every road into flat arrays. Stretch p runs from point p to point p + 1 of the same road.
// `ring` links road ends that meet at one spot, so a car can carry on along the next road.
// The grid lists the stretches in each 2 km cell, for quick picks near a point.
function buildRoadNet(roads) {
  const lines = roads.filter((r) => r && r.points && r.points.length > 1);
  let total = 0;
  for (const line of lines) total += line.points.length;
  const net = {
    x: new Float32Array(total), z: new Float32Array(total), len: new Float32Array(total), road: new Int32Array(total),
    start: new Int32Array(lines.length + 1), kind: new Uint8Array(lines.length), ring: new Int32Array(lines.length * 2),
    minX: Infinity, minZ: Infinity, cols: 0, rows: 0, cellStart: null, items: new Int32Array(0),
  };
  if (!total) return net;
  const ends = new Map();
  let k = 0, maxX = -Infinity, maxZ = -Infinity;
  lines.forEach((line, r) => {
    net.start[r] = k;
    net.kind[r] = clamp(line.kind | 0, 0, 3);
    for (const pt of line.points) {
      net.x[k] = pt[0]; net.z[k] = pt[1]; net.road[k] = r;
      if (k > net.start[r]) net.len[k - 1] = Math.hypot(net.x[k] - net.x[k - 1], net.z[k] - net.z[k - 1]);
      net.minX = Math.min(net.minX, pt[0]); maxX = Math.max(maxX, pt[0]);
      net.minZ = Math.min(net.minZ, pt[1]); maxZ = Math.max(maxZ, pt[1]);
      k++;
    }
    for (let e = 0; e < 2; e++) {                       // e = 0 is the road's first point, 1 its last
      const q = e ? k - 1 : net.start[r], id = r * 2 + e;
      const key = Math.round(net.x[q] / 0.02) * 100000 + Math.round(net.z[q] / 0.02);
      const other = ends.get(key);
      if (other === undefined) { net.ring[id] = id; ends.set(key, id); }
      else { net.ring[id] = net.ring[other]; net.ring[other] = id; }
    }
  });
  net.start[lines.length] = k;

  // Bucket the stretches by cell with a counting sort. Only one in six of the small roads
  // goes in, so just a few cars start on them.
  net.cols = Math.floor((maxX - net.minX) / CELL) + 1;
  net.rows = Math.floor((maxZ - net.minZ) / CELL) + 1;
  const cellOf = (p) => Math.floor((net.z[p] - net.minZ) / CELL) * net.cols + Math.floor((net.x[p] - net.minX) / CELL);
  const wanted = (p) => p + 1 < total && net.road[p] === net.road[p + 1] && net.len[p] > 0.001 && (net.kind[net.road[p]] < 3 || p % 6 === 0);
  net.cellStart = new Int32Array(net.cols * net.rows + 1);
  let count = 0;
  for (let p = 0; p < total; p++) if (wanted(p)) { net.cellStart[cellOf(p) + 1]++; count++; }
  for (let c = 0; c < net.cols * net.rows; c++) net.cellStart[c + 1] += net.cellStart[c];
  const fill = net.cellStart.slice();
  net.items = new Int32Array(count);
  for (let p = 0; p < total; p++) if (wanted(p)) net.items[fill[cellOf(p)]++] = p;
  return net;
}

// A random road stretch lying wholly within R of (fx, fz), or -1 after a few failed tries.
// `inner` (0 to 1) keeps picks out of the middle of the disc so new cars do not pop into view.
function pickStretch(net, fx, fz, R, inner) {
  const reach = (R - 0.05) * (R - 0.05);
  for (let tries = 0; tries < 10; tries++) {
    const a = Math.random() * TAU, r = R * Math.sqrt(inner * inner + (1 - inner * inner) * Math.random());
    const col = Math.floor((fx + Math.cos(a) * r - net.minX) / CELL), row = Math.floor((fz + Math.sin(a) * r - net.minZ) / CELL);
    if (col < 0 || col >= net.cols || row < 0 || row >= net.rows) continue;
    const c = row * net.cols + col, n = net.cellStart[c + 1] - net.cellStart[c];
    if (n === 0 || (n < 6 && Math.random() * 6 > n)) continue;        // go easy on nearly empty cells
    const p = net.items[net.cellStart[c] + ((Math.random() * n) | 0)];
    const ax = net.x[p] - fx, az = net.z[p] - fz, bx = net.x[p + 1] - fx, bz = net.z[p + 1] - fz;
    if (ax * ax + az * az < reach && bx * bx + bz * bz < reach) return p;
  }
  return -1;
}

// Another road end meeting this one at a junction (preferring the bigger roads), or -1.
function joinedEnd(net, end) {
  let main = 0, any = 0;
  for (let e = net.ring[end]; e !== end; e = net.ring[e]) { any++; if (net.kind[e >> 1] < 3) main++; }
  if (!any) return -1;
  let skip = (Math.random() * (main || any)) | 0;
  for (let e = net.ring[end]; e !== end; e = net.ring[e]) {
    if (main && net.kind[e >> 1] === 3) continue;
    if (skip-- === 0) return e;
  }
  return -1;
}

// ---------- cars ----------

function carShape(kit) {
  const s = newShape(kit.tint);
  box(s, 0, 0xffffff, 0, 0.0012, 0, 0.030, 0.0058, 0.013);            // body, tinted by the instance colour
  box(s, 0, 0x4a4f55, -0.002, 0.007, 0, 0.016, 0.004, 0.0112);        // cabin, a darker shade of the same
  addCarLights(s);
  return s;
}

function truckShape(kit) {
  const s = newShape(kit.tint);
  box(s, 0, 0xb8b8b8, 0.0105, 0.0012, 0, 0.009, 0.0066, 0.012);       // cab
  box(s, 0, 0xffffff, -0.0048, 0.0012, 0, 0.0204, 0.0092, 0.013);     // load box
  addCarLights(s);
  return s;
}

function addCarLights(s) {
  for (const side of [-0.004, 0.004]) {
    box(s, 1, 0xffffff, 0.015, 0.0028, side, 0.0016, 0.0028, 0.0042);   // headlights at the nose (+X)
    box(s, 2, 0xffffff, -0.015, 0.0028, side, 0.0016, 0.0028, 0.0042);  // tail lights
  }
}

function makeCars(THREE, world, kit) {
  const net = buildRoadNet(world.roads || []);
  if (!net.items.length) return null;
  const total = world.small ? 130 : 260, nTruck = Math.round(total * 0.12), nCar = total - nTruck;
  const lights = [kit.paint, kit.warm, kit.red];
  const carMesh = kit.instanced('cars', carShape(kit), lights, nCar);
  const truckMesh = kit.instanced('trucks', truckShape(kit), lights, nTruck);
  const carArr = carMesh.instanceMatrix.array, truckArr = truckMesh.instanceMatrix.array;

  // Per-car state: which stretch it is on, how far along it, which way, and so on.
  const seg = new Int32Array(total), dir = new Int8Array(total), on = new Uint8Array(total);
  const along = new Float32Array(total), pace = new Float32Array(total), head = new Float32Array(total);
  const px = new Float32Array(total), pz = new Float32Array(total);
  const sx = new Float32Array(total), sy = new Float32Array(total), sz = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const truck = i >= nCar, lorry = truck && i % 2 === 0, grow = 0.94 + Math.random() * 0.12;
    pace[i] = 0.85 + Math.random() * 0.3;
    sx[i] = truck ? (lorry ? 1.9 : 1.25) : grow;       // vans and lorries are the same model stretched
    sy[i] = truck ? (lorry ? 1.45 : 1.2) : grow;
    sz[i] = truck ? (lorry ? 1.15 : 1.05) : grow;
    kit.tint.setHex(CAR_COLOURS[(Math.random() * CAR_COLOURS.length) | 0]);
    if (truck) truckMesh.setColorAt(i - nCar, kit.tint); else carMesh.setColorAt(i, kit.tint);
  }
  let frame = 0;

  // Puts car i on a random stretch near the focus. Returns false if none was found.
  function spawn(i, fx, fz, R, inner) {
    const p = pickStretch(net, fx, fz, R, inner);
    on[i] = p < 0 ? 0 : 1;
    if (p < 0) return false;
    seg[i] = p; dir[i] = Math.random() < 0.5 ? 1 : -1; along[i] = Math.random() * net.len[p];
    return true;
  }

  // Moves car i along its road. At the road's end it carries on along a joined road, or turns round.
  function advance(i, dt) {
    let p = seg[i], s = along[i] + CAR_SPEED[net.kind[net.road[p]]] * pace[i] * dt;
    for (let hops = 0; hops < 4 && s > net.len[p]; hops++) {
      s -= net.len[p];
      const r = net.road[p];
      if (dir[i] > 0 && p < net.start[r + 1] - 2) p++;
      else if (dir[i] < 0 && p > net.start[r]) p--;
      else {
        const next = joinedEnd(net, r * 2 + (dir[i] > 0 ? 1 : 0));
        if (next < 0) dir[i] = -dir[i];
        else if (next & 1) { p = net.start[(next >> 1) + 1] - 2; dir[i] = -1; }   // enter at that road's last point
        else { p = net.start[next >> 1]; dir[i] = 1; }                            // enter at its first point
      }
    }
    seg[i] = p; along[i] = Math.min(s, net.len[p]);
  }

  // Works out where car i is and which way it points, and writes its matrix.
  // The heading eases toward the road's direction, so corners and U-turns are rounded.
  function place(i, turn) {
    const p = seg[i], len = net.len[p], t = len > 0 ? along[i] / len : 0, u = dir[i] > 0 ? t : 1 - t;
    const x0 = net.x[p], z0 = net.z[p], x1 = net.x[p + 1], z1 = net.z[p + 1];
    if (len > 0) head[i] = easeAngle(head[i], Math.atan2((z1 - z0) * dir[i], (x1 - x0) * dir[i]), turn);
    const fx = Math.cos(head[i]), fz = Math.sin(head[i]);
    const x = x0 + (x1 - x0) * u - fz * LANE, z = z0 + (z1 - z0) * u + fx * LANE;   // (-fz, fx) is to the right
    px[i] = x; pz[i] = z;
    const truck = i >= nCar;
    setMatrix(truck ? truckArr : carArr, (truck ? i - nCar : i) * 16, x, kit.lift(x, z) + 0.032, z, fx, fz, sx[i], sy[i], sz[i], 1, 0);
  }

  return function updateCars(dt, focus) {
    const show = focus.far <= 30;                      // whole-map view: too small to see, so skip the work
    carMesh.visible = truckMesh.visible = show;
    if (!show) return;
    const R = clamp(focus.far * 2.2, 6, 16), R2 = R * R, turn = 1 - Math.exp(-dt * 5);
    frame++;
    for (let i = 0; i < total; i++) {
      let inner = 0;
      if (on[i]) {
        advance(i, dt);
        place(i, turn);
        const dx = px[i] - focus.x, dz = pz[i] - focus.z, d2 = dx * dx + dz * dz;
        if (d2 <= R2) continue;
        if (d2 < 4 * R2) inner = 0.45;                 // the view drifted: re-enter away from the middle
      } else if ((frame + i) & 7) continue;            // waiting cars only retry every eighth frame
      if (spawn(i, focus.x, focus.z, R, inner)) place(i, 1);
      else hideInstance(i >= nCar ? truckArr : carArr, (i >= nCar ? i - nCar : i) * 16);
    }
    carMesh.instanceMatrix.needsUpdate = true;
    truckMesh.instanceMatrix.needsUpdate = true;
  };
}

// ---------- trains ----------

// Finds, and takes out of `left`, the piece that best carries on from the chain's last point.
// Its nearer end must be within 0.05 km, and it must head onward: with double track, a piece
// of the other track that points back the way we came would fold the chain over on itself.
function nextPiece(chain, left) {
  const tail = chain[chain.length - 1], prev = chain[chain.length - 2];
  let best = -1, bestGap = 0.05, flip = false;
  for (let k = 0; k < left.length; k++) {
    const p = left[k], m = p.length - 1;
    for (let e = 0; e < 2; e++) {
      const a = e ? p[m] : p[0], b = e ? p[m - 1] : p[1];
      const gap = Math.hypot(a[0] - tail[0], a[1] - tail[1]);
      const onward = (b[0] - a[0]) * (tail[0] - prev[0]) + (b[1] - a[1]) * (tail[1] - prev[1]) > 0;
      if (gap <= bestGap && onward) { best = k; bestGap = gap; flip = e === 1; }
    }
  }
  if (best < 0) return null;
  const piece = left.splice(best, 1)[0];
  return flip ? piece.slice().reverse() : piece;
}

// Joins the loose rail pieces end to end into chains, longest first.
function joinRails(rails) {
  const left = [], chains = [];
  for (const r of rails) if (r && r.points && r.points.length > 1) left.push(r.points);
  while (left.length) {
    const chain = left.pop().slice();
    for (let pass = 0; pass < 2; pass++) {             // grow one end as far as it goes, then the other
      for (let next = nextPiece(chain, left); next; next = nextPiece(chain, left)) {
        for (let j = 1; j < next.length; j++) chain.push(next[j]);
      }
      chain.reverse();
    }
    chains.push(makePath(chain));
  }
  return chains.sort((a, b) => b.length - a.length);
}

// The two lines to run trains on: the longest chain, then the longest one that is a different
// railway (its middle is over 1 km from the first), not the first line's second track.
function pickRailLines(rails) {
  const chains = joinRails(rails).filter((c) => c.length > TRAIN_LENGTH + 1);
  if (chains.length < 2) return chains;
  const other = chains.slice(1).find((c) => farFrom(chains[0], c.x[c.n >> 1], c.z[c.n >> 1], 1));
  return [chains[0], other || chains[1]];
}

function railShape(kit, loco) {
  const s = newShape(kit.tint);
  if (loco) {
    box(s, 0, 0x46505c, -0.004, 0.002, 0, 0.077, 0.0115, 0.014);      // dark body
    box(s, 0, 0xe3a83a, 0.0385, 0.002, 0, 0.008, 0.0105, 0.014);      // honey nose at the front (+X)
    box(s, 1, 0xffffff, 0.029, 0.0095, 0, 0.006, 0.0025, 0.0145);     // cab windows
  } else {
    box(s, 0, 0xc9ced3, 0, 0.002, 0, 0.085, 0.0115, 0.014);           // silver body
    box(s, 1, 0xffffff, 0, 0.0085, 0, 0.074, 0.003, 0.0145);          // window strip down both sides
  }
  box(s, 0, 0x2f5fa8, loco ? -0.004 : 0, 0.0045, 0, loco ? 0.0772 : 0.0852, 0.002, 0.0143);   // blue stripe
  box(s, 0, 0x3d4148, 0, 0.0135, 0, 0.08, 0.0025, 0.008);                                      // dark roof, narrow so the silver shows from the air
  return s;
}

function lampShape(kit) {
  const s = newShape(kit.tint);
  box(s, 0, 0xffffff, 0.0432, 0.007, 0, 0.0015, 0.004, 0.006);
  return s;
}

function makeTrains(THREE, world, kit) {
  const lines = pickRailLines(world.rails || []);
  if (!lines.length) return null;
  const coaches = kit.instanced('coaches', railShape(kit, false), [kit.paint, kit.windows], lines.length * 5);
  const locos = kit.instanced('locos', railShape(kit, true), [kit.paint, kit.windows], lines.length);
  const lamps = kit.instanced('trainLamps', lampShape(kit), [kit.warm], lines.length);
  const coachArr = coaches.instanceMatrix.array, locoArr = locos.instanceMatrix.array, lampArr = lamps.instanceMatrix.array;
  // `at` is where the train's rear end is along the line; the locomotive is always at the far end.
  const trains = lines.map((path, i) => ({ path, max: path.length - TRAIN_LENGTH, at: (path.length - TRAIN_LENGTH) * (i ? 0.65 : 0.3), dir: i ? -1 : 1, speed: 0, wait: 0 }));

  // Runs to the end of the line, easing to a stop, waits six seconds, then sets off back.
  function drive(t, dt) {
    if (t.wait > 0) { t.wait -= dt; return; }
    const ahead = t.dir > 0 ? t.max - t.at : t.at;
    t.speed = Math.min(TRAIN_SPEED, Math.sqrt(2 * TRAIN_BRAKE * ahead) + 0.003, t.speed + TRAIN_BRAKE * dt);
    t.at += t.dir * t.speed * dt;
    if (ahead - t.speed * dt <= 0) { t.at = t.dir > 0 ? t.max : 0; t.speed = 0; t.dir = -t.dir; t.wait = 6; }
  }

  return function updateTrains(dt) {
    for (let i = 0; i < trains.length; i++) {
      const t = trains[i];
      drive(t, dt);
      for (let k = 0; k < 6; k++) {                    // five coaches, then the locomotive (k = 5)
        // Each vehicle sits on the line at two points, like bogies, so it follows the curves.
        const mid = t.at + (k + 0.5) * PITCH;
        samplePath(t.path, mid - 0.03);
        const x0 = atX, z0 = atZ;
        samplePath(t.path, mid + 0.03);
        const dx = atX - x0, dz = atZ - z0, len = Math.hypot(dx, dz);
        const fx = len > 0 ? dx / len : 1, fz = len > 0 ? dz / len : 0;
        const x = (x0 + atX) / 2, z = (z0 + atZ) / 2, y = kit.lift(x, z) + 0.034;
        if (k < 5) setMatrix(coachArr, (i * 5 + k) * 16, x, y, z, fx, fz, 1, 1, 1, 1, 0);
        else setMatrix(locoArr, i * 16, x, y, z, fx, fz, 1, 1, 1, 1, 0);
        // The headlight goes on whichever end is leading: the loco's nose, or the last coach's tail.
        if (k === (t.dir > 0 ? 5 : 0)) setMatrix(lampArr, i * 16, x, y, z, fx * t.dir, fz * t.dir, 1, 1, 1, 1, 0);
      }
    }
    coaches.instanceMatrix.needsUpdate = locos.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true;
  };
}

// ---------- boats ----------

// A V of two long thin triangles trailing behind the stern, fading out, just above the water.
function addWake(s, stern, length, spread) {
  for (const side of [-1, 1]) {
    tri(s, 1, 0xeef6f7, [stern + 0.01, -0.006, side * 0.003, 0.9], [stern - length, -0.006, side * spread * 0.55, 0], [stern - length, -0.006, side * spread, 0]);
  }
}

// The boats' origin is 0.01 km above the water, so hulls reach down to y = -0.008 to sit in it.
function sailboatShape(kit) {
  const s = newShape(kit.tint);
  box(s, 0, 0xf4f1ea, -0.006, -0.008, 0, 0.054, 0.014, 0.016);        // hull
  box(s, 0, 0xf4f1ea, 0.029, -0.008, 0, 0.016, 0.012, 0.009);         // narrower bow (+X)
  box(s, 0, 0xc9a878, -0.01, 0.006, 0, 0.016, 0.004, 0.009);          // cabin
  tri(s, 0, 0xfbf8f0, [0.004, 0.008, 0], [0.004, 0.08, 0], [-0.03, 0.011, 0.007]);     // mainsail, swung out a little
  tri(s, 0, 0xfbf8f0, [0.007, 0.066, 0], [0.034, 0.006, 0], [0.007, 0.008, 0.004]);    // jib
  box(s, 2, 0xffffff, 0.004, 0.08, 0, 0.003, 0.003, 0.003);           // masthead light
  addWake(s, -0.033, 0.22, 0.05);
  return s;
}

function bargeShape(kit) {
  const s = newShape(kit.tint);
  box(s, 0, 0x4a4f55, 0.022, -0.008, 0, 0.116, 0.013, 0.026);         // barge, out in front
  box(s, 0, 0xcdb48a, 0.022, 0.005, 0, 0.1, 0.004, 0.02);             // its load of gravel
  box(s, 0, 0x8c3b2e, -0.058, -0.008, 0, 0.04, 0.015, 0.016);         // tug pushing from behind
  box(s, 0, 0xf2efe8, -0.058, 0.007, 0, 0.016, 0.01, 0.011);          // wheelhouse
  box(s, 2, 0xffffff, -0.058, 0.017, 0, 0.003, 0.003, 0.003);         // light on the wheelhouse
  addWake(s, -0.078, 0.4, 0.09);
  return s;
}

function makeBoats(THREE, world, kit) {
  const river = makePath(world.river || []);
  if (river.length < 2) return null;
  const total = world.small ? 4 : 7, nSail = Math.ceil(total / 2);
  const materials = [kit.cloth, kit.foam, kit.warm];
  const sails = kit.instanced('sailboats', sailboatShape(kit), materials, nSail);
  const barges = kit.instanced('barges', bargeShape(kit), materials, total - nSail);
  const sailArr = sails.instanceMatrix.array, bargeArr = barges.instanceMatrix.array;
  const at = new Float32Array(total), pace = new Float32Array(total), side = new Float32Array(total);
  const head = new Float32Array(total), dir = new Int8Array(total);
  for (let i = 0; i < total; i++) {
    const slot = i < nSail ? i * 2 : (i - nSail) * 2 + 1;            // sailing boats and barges take turns down the river
    at[i] = river.length * (slot + 0.3 + Math.random() * 0.4) / total;
    pace[i] = i < nSail ? 0.026 + Math.random() * 0.009 : 0.02 + Math.random() * 0.005;
    side[i] = (Math.random() - 0.5) * 0.5;                           // km to one side of the centre line
    dir[i] = Math.random() < 0.5 ? 1 : -1;
  }
  let started = false;

  return function updateBoats(dt) {
    const turn = started ? 1 - Math.exp(-dt * 0.8) : 1;              // first frame: point the right way at once
    started = true;
    for (let i = 0; i < total; i++) {
      at[i] += dir[i] * pace[i] * dt;
      if (at[i] > river.length - 0.3) dir[i] = -1; else if (at[i] < 0.3) dir[i] = 1;   // turn round at the ends
      at[i] = clamp(at[i], 0.2, river.length - 0.2);
      samplePath(river, at[i] - 0.15);
      const x0 = atX, z0 = atZ;
      samplePath(river, at[i] + 0.15);
      const dx = atX - x0, dz = atZ - z0, len = Math.hypot(dx, dz) || 1, tx = dx / len, tz = dz / len;
      head[i] = easeAngle(head[i], Math.atan2(tz * dir[i], tx * dir[i]), turn);
      const x = (x0 + atX) / 2 - tz * side[i], z = (z0 + atZ) / 2 + tx * side[i];
      if (kit.lift(x, z) > 0.06) side[i] -= Math.sign(side[i]) * Math.min(Math.abs(side[i]), 0.004 * dt);   // over land: ease back toward mid-channel
      const sail = i < nSail;
      setMatrix(sail ? sailArr : bargeArr, (sail ? i : i - nSail) * 16, x, 0.03, z, Math.cos(head[i]), Math.sin(head[i]), 1, 1, 1, 1, 0);
    }
    sails.instanceMatrix.needsUpdate = barges.instanceMatrix.needsUpdate = true;
  };
}

// ---------- birds ----------

// One wing: a thin dark triangle from the body (the local X axis) out to a swept-back tip at +Z.
function wingShape(kit) {
  const s = newShape(kit.tint);
  tri(s, 0, 0x2b2a2c, [0.005, 0, 0], [-0.002, 0, 0], [-0.006, 0, 0.015]);
  return s;
}

function makeBirds(THREE, world, kit) {
  const total = world.small ? 8 : 16;
  const wings = kit.instanced('birds', wingShape(kit), [kit.cloth], total * 2);   // two wing instances per bird
  const arr = wings.instanceMatrix.array;
  const seed = new Float32Array(total);
  for (let i = 0; i < total; i++) seed[i] = Math.random();
  let cx = 0, cz = 0, cy = 0, clock = 0;
  wings.visible = false;

  return function updateBirds(dt, focus) {
    if (!(focus.far < 14)) { wings.visible = false; return; }
    // The flock's centre eases after the focus. If it was hidden, or the view has jumped more
    // than 6 km away, it starts again over the focus instead of racing across the map.
    const near = Math.hypot(focus.x - cx, focus.z - cz) < 6;
    const k = wings.visible && near ? 1 - Math.exp(-dt * 0.5) : 1;
    wings.visible = true;
    cx += (focus.x - cx) * k; cz += (focus.z - cz) * k;
    cy += (kit.lift(cx, cz) - cy) * k;
    clock += dt;
    for (let i = 0; i < total; i++) {
      const u = seed[i], a = u * TAU * 3 + clock * (0.1 + u * 0.04);              // slow circling, each at its own rate
      const rad = 0.22 + u * 0.3 + 0.08 * Math.sin(clock * 0.11 + i * 1.7);       // wandering in and out
      const x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad;
      const y = cy + 0.7 + 0.18 * Math.sin(clock * 0.07 + i * 2.3);               // 0.5 to 0.9 km up
      // A few flaps, then a glide. `raise` is how far the wing tips are raised, in radians.
      const effort = Math.max(0, Math.sin(clock * 0.35 + i * 1.9));
      const raise = 0.12 + 0.5 * effort * Math.sin(clock * 7 + i * 1.3), c = Math.cos(raise), s = Math.sin(raise);
      const fx = -Math.sin(a), fz = Math.cos(a);                                  // flying along the circle
      setMatrix(arr, i * 32, x, y, z, fx, fz, 1, 1, 1, c, s);                     // right wing
      setMatrix(arr, i * 32 + 16, x, y, z, fx, fz, 1, 1, 1, -c, s);               // left wing: the same, rolled over
    }
    wings.instanceMatrix.needsUpdate = true;
  };
}

// ---------- the whole thing ----------

export function makeLife(THREE, world) {
  const group = new THREE.Group();
  group.name = 'life';
  const kit = makeKit(THREE, group, world.lift);
  const parts = [makeCars(THREE, world, kit), makeTrains(THREE, world, kit), makeBoats(THREE, world, kit), makeBirds(THREE, world, kit)].filter(Boolean);
  let last = null;

  // Steps everything by the time since the last call, capped at a tenth of a second so a
  // pause (or a jump in `seconds`) just carries on from where things were.
  function update(seconds, focus) {
    const dt = last === null ? 0 : clamp(seconds - last, 0, 0.1) || 0;
    last = seconds;
    for (let i = 0; i < parts.length; i++) parts[i](dt, focus);
  }

  // 0 = day, 1 = dusk: lights and windows glow more as it gets darker.
  function setDusk(amount) {
    const k = clamp(amount, 0, 1) || 0;
    kit.warm.emissiveIntensity = 0.15 + 2.2 * k;
    kit.red.emissiveIntensity = 0.1 + 1.8 * k;
    kit.windows.emissiveIntensity = 0.02 + 1.5 * k;
  }

  setDusk(0);
  return { group, update, setDusk };
}
