// map-miniatures.js
// Small stylised 3D models ("miniatures") that stand on the Hudson Valley map,
// one for each kind of place. No imports: the caller passes THREE in.
//
// Every model sits on the ground (y = 0), is centred on the origin and fits in
// a box about 1 wide, 1 deep and up to 1 tall. Front is +z, up is +y.
// All sizes below are fractions of that 1-unit box.

const C = {
  cream: '#f6f3ea', white: '#fbfaf5', putty: '#e3ddcc', butter: '#ead9a0', ink: '#25241e',
  moss: '#5d6548', clay: '#b0563b', darkClay: '#94452d', red: '#b5362a',
  honey: '#e3a83a', honeyDark: '#c48a26',
  stone: '#a59c8c', stoneLight: '#bdb4a2', stoneDark: '#877e70', slate: '#56585a', silver: '#c9ccc8',
  leaf: '#3f5a2a', leafDark: '#2f4a22', vine: '#567a2e', vineDark: '#44682a',
  grass: '#6f8a45', grassLight: '#8aa055', water: '#3b6470',
  wood: '#8a6a47', woodDark: '#5e4630', bark: '#6b4f36',
  glass: '#2c3638', road: '#8f8778', earth: '#a3875c', sand: '#cfc3a0'
};
const GABLE = [[-0.5, 0], [0.5, 0], [0, 1]];
const GAMBREL = [[-0.5, 0], [0.5, 0], [0.3, 0.62], [0, 1], [-0.3, 0.62]];

// The kit: helpers that add parts to one miniature. Each geometry and each
// material is made once per miniature and shared by every mesh that needs it.
function makeKit(THREE) {
  const root = new THREE.Group();
  let target = root; // the group new meshes are added to
  let treeCount = 0;
  const mats = new Map();
  const geos = new Map();

  // Material for a colour (plus optional extras such as metalness or emissive).
  const mat = (color, extra) => {
    const key = color + (extra ? JSON.stringify(extra) : '');
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true, ...extra }));
    return mats.get(key);
  };
  const M = (m) => (typeof m === 'string' ? mat(m) : m);
  const geo = (key, make) => {
    if (!geos.has(key)) geos.set(key, make());
    return geos.get(key);
  };
  // Add one mesh at (x, y, z), stretched to (sx, sy, sz). Every mesh casts and receives shadow.
  const put = (geometry, material, x, y, z, sx, sy, sz) => {
    const mesh = new THREE.Mesh(geometry, M(material));
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    target.add(mesh);
    return mesh;
  };

  // A sub-group with its own position and turn; build() adds parts in its local frame.
  const part = (x, y, z, rotY, build) => {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotY;
    target.add(group);
    const previous = target;
    target = group;
    build();
    target = previous;
    return group;
  };

  // Box: w wide (x), h tall, d deep (z). x and z are its centre, y is its underside.
  const box = (w, h, d, m, x, y, z) =>
    put(geo('box', () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), m, x, y, z, w, h, d);
  // Upright cylinder standing on y. top is the top radius as a fraction of r (0 makes a cone).
  const cyl = (r, h, m, x, y, z, seg = 10, top = 1) =>
    put(geo(`cyl${seg}/${top}`, () => new THREE.CylinderGeometry(top, 1, 1, seg).translate(0, 0.5, 0)), m, x, y, z, r, h, r);
  const cone = (r, h, m, x, y, z, seg = 8) => cyl(r, h, m, x, y, z, seg, 0);
  // Lying cylinder centred on (x, y, z), with its axis along 'x' or 'z'.
  const rod = (r, len, m, x, y, z, axis, seg = 8) => {
    const c = axis === 'x' ? cyl(r, len, m, x - len / 2, y, z, seg) : cyl(r, len, m, x, y, z - len / 2, seg);
    if (axis === 'x') c.rotation.z = -Math.PI / 2;
    else c.rotation.x = Math.PI / 2;
    return c;
  };
  // Four-sided pyramid with a square base of side w, standing on y.
  const pyramid = (w, h, m, x, y, z) =>
    put(geo('pyramid', () => new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0)), m, x, y, z, w, h, w);
  // Faceted ball centred on (x, y, z); squash flattens or stretches its height.
  const ball = (r, m, x, y, z, squash = 1) =>
    put(geo('ball', () => new THREE.SphereGeometry(1, 7, 5)), m, x, y, z, r, r * squash, r);
  // Solid with a constant cross-section (given as [z, y] points in a 1 x 1 square),
  // running along x. Used for gable ends and the gambrel barn end.
  const prism = (points, len, h, d, m, x, y, z) => {
    const g = geo('prism' + points, () => {
      const shape = new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b)));
      return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2);
    });
    return put(g, m, x, y, z, len, h, d);
  };
  // Half-round arch: w wide (x), h tall, d deep (z), standing on y.
  const arch = (w, h, d, m, x, y, z) => {
    const g = geo('arch', () => {
      const shape = new THREE.Shape();
      shape.moveTo(-0.5, 0);
      shape.absarc(0, 0, 0.5, Math.PI, 0, true);
      shape.lineTo(-0.5, 0);
      return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.5).scale(1, 2, 1);
    });
    return put(g, m, x, y, z, w, h, d);
  };

  // Thin sloping slab, len long (x), from point (z0, y0) to (z1, y1) with z0 < z1.
  // Those points are its underside; its thickness t grows upward.
  const slab = (len, z0, y0, z1, y1, t, m, x = 0) => {
    const s = box(len, t, Math.hypot(z1 - z0, y1 - y0), m, x, (y0 + y1) / 2, (z0 + z1) / 2);
    s.rotation.x = Math.atan2(y0 - y1, z1 - z0);
    return s;
  };
  // Roof skin: slabs that follow a profile of [z, y] points (z rising), lengthened
  // a touch where two slabs meet so the outer faces join cleanly.
  const skin = (profile, len, t, m) => {
    const angles = profile.slice(1).map((p, i) => Math.atan2(p[1] - profile[i][1], p[0] - profile[i][0]));
    angles.forEach((a, i) => {
      const before = i ? t * Math.tan(Math.abs(a - angles[i - 1]) / 2) : 0;
      const after = i < angles.length - 1 ? t * Math.tan(Math.abs(angles[i + 1] - a) / 2) : 0;
      const [z0, y0] = profile[i];
      const [z1, y1] = profile[i + 1];
      slab(len, z0 - before * Math.cos(a), y0 - before * Math.sin(a), z1 + after * Math.cos(a), y1 + after * Math.sin(a), t, m);
    });
  };
  // Pitched roof sitting on walls w long and d deep, whose top is at y: gable-end
  // walls plus two overhanging roof slabs. The ridge runs along x, or along z if alongZ.
  const roof = (w, d, rise, roofM, wallM, x, y, z, alongZ = false, over = 0.02, t = 0.012) =>
    part(x, y, z, alongZ ? Math.PI / 2 : 0, () => {
      const run = d / 2;
      const a = Math.atan2(rise, run);
      const oz = over * Math.cos(a);
      const oy = over * Math.sin(a);
      prism(GABLE, w, rise, d, wallM, 0, 0, 0);
      skin([[-run - oz, -oy], [0, rise], [run + oz, -oy]], w + over * 2, t, roofM);
    });

  // Window on a wall: dark pane, sitting just proud of the wall, with an optional
  // pale frame. (x, z) is a point on the wall face, y is the bottom of the pane.
  // onX is true for walls that face along x.
  const win = (x, y, z, w, h, onX = false, frame = C.putty) => {
    if (frame) box(onX ? 0.006 : w + 0.014, h + 0.014, onX ? w + 0.014 : 0.006, frame, x, y - 0.007, z);
    box(onX ? 0.012 : w, h, onX ? w : 0.012, C.glass, x, y, z);
  };

  // Tree of height h: short trunk plus two stacked cones (fir) or a faceted ball.
  const tree = (x, z, h = 0.3, fir = true) => {
    const [a, b] = treeCount++ % 2 ? [C.leaf, C.leafDark] : [C.leafDark, C.leaf];
    cyl(h * 0.06, h * 0.36, C.bark, x, 0, z, 6, 0.7);
    if (fir) {
      cone(h * 0.26, h * 0.5, a, x, h * 0.2, z, 7);
      cone(h * 0.19, h * 0.46, b, x, h * 0.54, z, 7);
    } else {
      ball(h * 0.36, b, x, h * 0.62, z, 1.02);
    }
  };

  return { root, mat, part, box, cyl, cone, rod, pyramid, ball, prism, arch, slab, skin, roof, win, tree };
}

// house: the rental home. Cream walls, honey roof, brick chimney, deck, trees.
function buildHouse(k) {
  const { box, roof, win, tree, part } = k;
  part(-0.16, 0, -0.02, 0, () => {
    // Stone footing, cream walls, putty band under the eaves
    box(0.48, 0.04, 0.32, C.stone, 0, 0, 0);
    box(0.46, 0.25, 0.30, C.cream, 0, 0.04, 0);
    box(0.47, 0.014, 0.31, C.putty, 0, 0.276, 0);
    // Honey roof (ridge along x) with a darker ridge cap
    roof(0.46, 0.30, 0.17, C.honey, C.cream, 0, 0.29, 0, false, 0.03);
    box(0.53, 0.014, 0.026, C.honeyDark, 0, 0.468, 0);
    // Brick chimney up the left end wall: wide base, slimmer stack, cap and pot
    box(0.06, 0.24, 0.10, C.clay, -0.255, 0, 0);
    box(0.06, 0.32, 0.06, C.clay, -0.255, 0.24, 0);
    box(0.076, 0.014, 0.076, C.darkClay, -0.255, 0.56, 0);
    box(0.03, 0.02, 0.03, C.ink, -0.255, 0.574, 0);
    // Front: door with frame, two windows with sills and moss shutters
    box(0.066, 0.118, 0.006, C.putty, 0, 0.04, 0.15);
    box(0.05, 0.11, 0.014, C.moss, 0, 0.04, 0.15);
    for (const x of [-0.14, 0.14]) {
      win(x, 0.12, 0.15, 0.06, 0.085);
      box(0.08, 0.008, 0.02, C.putty, x, 0.105, 0.15);
      for (const s of [-1, 1]) box(0.014, 0.085, 0.008, C.moss, x + s * 0.044, 0.12, 0.15);
    }
    // Front porch: stone floor and step, two posts, a beam and a small honey roof
    box(0.12, 0.045, 0.06, C.stone, 0, 0, 0.18);
    box(0.09, 0.02, 0.03, C.stone, 0, 0, 0.225);
    for (const x of [-0.048, 0.048]) box(0.01, 0.12, 0.01, C.putty, x, 0.04, 0.2);
    box(0.12, 0.012, 0.075, C.putty, 0, 0.158, 0.185);
    roof(0.075, 0.12, 0.035, C.honey, C.cream, 0, 0.17, 0.185, true, 0.01, 0.008);
    // Two dormers set into the front slope of the roof
    for (const x of [-0.11, 0.11]) {
      box(0.07, 0.10, 0.09, C.cream, x, 0.31, 0.085);
      roof(0.11, 0.09, 0.035, C.honey, C.cream, x, 0.41, 0.085, true, 0.012, 0.008);
      win(x, 0.345, 0.13, 0.036, 0.045);
    }
    // Right end: glass doors onto the deck and a small attic window
    win(0.23, 0.06, 0, 0.11, 0.12, true);
    win(0.23, 0.32, 0, 0.04, 0.045, true);
    // Back and left-end windows
    for (const x of [-0.14, 0, 0.14]) win(x, 0.12, -0.15, 0.06, 0.085);
    for (const z of [-0.095, 0.095]) win(-0.23, 0.12, z, 0.04, 0.07, true);
    // Deck on the right: boards on short posts, cream railing, two steps down the front
    box(0.24, 0.02, 0.26, C.wood, 0.35, 0.04, 0);
    for (const x of [0.245, 0.455]) for (const z of [-0.115, 0.115]) box(0.014, 0.04, 0.014, C.woodDark, x, 0, z);
    for (const [x, z] of [[0.465, -0.125], [0.465, 0], [0.465, 0.125], [0.35, -0.125], [0.35, 0.125], [0.235, -0.125]]) {
      box(0.01, 0.065, 0.01, C.cream, x, 0.06, z);
    }
    box(0.24, 0.008, 0.012, C.cream, 0.35, 0.117, -0.125);
    box(0.012, 0.008, 0.26, C.cream, 0.465, 0.117, 0);
    box(0.125, 0.008, 0.012, C.cream, 0.4075, 0.117, 0.125);
    box(0.09, 0.04, 0.03, C.wood, 0.29, 0, 0.145);
    box(0.09, 0.02, 0.03, C.wood, 0.29, 0, 0.175);
  });
  // Trees beside the house
  tree(0.40, -0.28, 0.40, true);
  tree(0.41, 0.24, 0.30, false);
  tree(-0.40, 0.26, 0.24, false);
}

// town: Pine Plains. Small buildings around a crossroads, white church, clock tower.
function buildTown(k) {
  const { box, rod, pyramid, ball, roof, win, tree, part } = k;
  // The crossroads (one road a hair lower so the two tops never flicker)
  box(0.96, 0.008, 0.09, C.road, 0, 0, 0);
  box(0.09, 0.007, 0.96, C.road, 0, 0, 0);

  // One small building: front faces its own +z, ridge along its own x.
  const cottage = (x, z, rotY, w, d, h, rise, wallC, roofC, doorC) => part(x, 0, z, rotY, () => {
    box(w, h, d, wallC, 0, 0, 0);
    roof(w, d, rise, roofC, wallC, 0, h, 0);
    box(0.028, 0.055, 0.012, doorC, 0, 0, d / 2);
    for (const s of [-1, 1]) {
      win(s * w * 0.3, h * 0.4, d / 2, 0.028, 0.036, false, null);
      win(s * w * 0.22, h * 0.4, -d / 2, 0.028, 0.036, false, null);
    }
    box(0.024, rise * 0.5 + 0.035, 0.024, C.darkClay, w * 0.3, h + rise * 0.5, 0); // chimney
  });
  cottage(-0.20, -0.16, 0, 0.20, 0.13, 0.11, 0.06, C.cream, C.clay, C.moss);
  cottage(-0.13, -0.37, Math.PI / 2, 0.16, 0.12, 0.10, 0.055, C.putty, C.slate, C.darkClay);
  cottage(-0.38, -0.36, 0, 0.14, 0.12, 0.09, 0.06, C.clay, C.slate, C.cream);
  cottage(0.17, 0.20, -Math.PI / 2, 0.20, 0.13, 0.12, 0.06, C.butter, C.darkClay, C.moss);
  cottage(0.37, 0.14, Math.PI, 0.15, 0.12, 0.10, 0.055, C.clay, C.slate, C.cream);
  cottage(0.365, 0.395, 0, 0.18, 0.11, 0.085, 0.06, C.putty, C.clay, C.ink);

  // White church: nave with tall windows, west tower, belfry, slate spire and cross
  part(0.31, 0, -0.20, 0, () => {
    box(0.27, 0.012, 0.15, C.stone, 0, 0, 0);
    box(0.26, 0.15, 0.14, C.white, 0, 0, 0);
    roof(0.26, 0.14, 0.09, C.slate, C.white, 0, 0.15, 0);
    for (const x of [-0.06, 0.01, 0.08]) for (const z of [-0.07, 0.07]) win(x, 0.045, z, 0.02, 0.07, false, null);
    rod(0.02, 0.012, C.glass, 0.13, 0.17, 0, 'x');
    box(0.09, 0.30, 0.09, C.white, -0.17, 0, 0);
    box(0.10, 0.012, 0.10, C.putty, -0.17, 0.30, 0);
    box(0.075, 0.07, 0.075, C.white, -0.17, 0.312, 0);
    box(0.087, 0.04, 0.03, C.ink, -0.17, 0.325, 0); // belfry openings
    box(0.03, 0.04, 0.087, C.ink, -0.17, 0.325, 0);
    box(0.09, 0.01, 0.09, C.putty, -0.17, 0.382, 0);
    pyramid(0.085, 0.20, C.slate, -0.17, 0.392, 0);
    box(0.006, 0.04, 0.006, C.ink, -0.17, 0.585, 0);
    box(0.022, 0.006, 0.006, C.ink, -0.17, 0.607, 0);
    box(0.012, 0.07, 0.035, C.darkClay, -0.215, 0, 0); // door facing the road
    box(0.03, 0.01, 0.06, C.stone, -0.23, 0, 0);
  });

  // Brick town hall facing the main road
  part(-0.27, 0, 0.20, Math.PI, () => {
    box(0.24, 0.14, 0.15, C.clay, 0, 0, 0);
    box(0.25, 0.012, 0.16, C.putty, 0, 0.128, 0);
    roof(0.24, 0.15, 0.07, C.slate, C.clay, 0, 0.14, 0);
    box(0.054, 0.082, 0.006, C.putty, 0, 0, 0.075);
    box(0.04, 0.075, 0.012, C.ink, 0, 0, 0.075);
    for (const x of [-0.075, 0.075]) win(x, 0.05, 0.075, 0.035, 0.05);
    for (const x of [-0.07, 0, 0.07]) win(x, 0.05, -0.075, 0.03, 0.045, false, null);
  });
  // Clock tower on the hall's corner by the crossroads
  const [tx, tz] = [-0.12, 0.11];
  box(0.085, 0.44, 0.085, C.clay, tx, 0, tz);
  box(0.095, 0.012, 0.095, C.putty, tx, 0.34, tz);
  box(0.10, 0.014, 0.10, C.putty, tx, 0.44, tz);
  pyramid(0.10, 0.10, C.slate, tx, 0.454, tz);
  ball(0.01, C.honey, tx, 0.556, tz);
  for (let i = 0; i < 4; i++) {
    // A clock face with two hands on each side
    part(tx, 0.395, tz, (i * Math.PI) / 2, () => {
      rod(0.03, 0.01, C.cream, 0, 0, 0.0425, 'z', 10);
      box(0.005, 0.022, 0.004, C.ink, 0, 0, 0.0485);
      box(0.016, 0.005, 0.004, C.ink, 0.006, 0, 0.0485);
    });
  }

  // Trees in the back gardens: [x, z, height, fir?]
  const trees = [[0.42, -0.40, 0.26, true], [0.22, -0.40, 0.20, false], [-0.42, -0.15, 0.20, false],
    [-0.40, 0.40, 0.28, true], [-0.20, 0.40, 0.22, false], [0.12, 0.42, 0.18, false]];
  for (const t of trees) tree(...t);
}

// castle: Wing's Castle. Hand-built stone towers, walls, gate arch, cone roofs.
function buildCastle(k) {
  const { box, cyl, cone, arch } = k;
  const S = 0.034; // size of one merlon (a tooth of a battlement)
  // Row of n merlons from one point to another, on top of a wall at height y.
  const merlons = (x0, z0, x1, z1, y, n, m) => {
    for (let i = 0; i < n; i++) {
      const f = n > 1 ? i / (n - 1) : 0.5;
      box(S, S, S, m, x0 + (x1 - x0) * f, y, z0 + (z1 - z0) * f);
    }
  };
  // Battlement all round the top of a square tower (nx teeth across, nz deep).
  const crown = (x, z, w, d, y, nx, nz, m) => {
    const hx = (w - S) / 2;
    const hz = (d - S) / 2;
    const step = nz > 1 ? (2 * hz) / (nz - 1) : 0;
    merlons(x - hx, z + hz, x + hx, z + hz, y, nx, m);
    merlons(x - hx, z - hz, x + hx, z - hz, y, nx, m);
    if (nz > 2) {
      merlons(x - hx, z - hz + step, x - hx, z + hz - step, y, nz - 2, m);
      merlons(x + hx, z - hz + step, x + hx, z + hz - step, y, nz - 2, m);
    }
  };
  // Round tower: tapered shaft, a wider ring at the top, then a cone roof or a ring
  // of merlons. slits are the compass angles of its arrow slits.
  const roundTower = (x, z, r, h, m, roofC, slits) => {
    cyl(r, h, m, x, 0, z, 9, 0.9);
    cyl(r * 1.04, 0.03, C.stoneDark, x, h, z, 9);
    if (roofC) {
      cone(r * 1.22, r * 2.1, roofC, x, h + 0.03, z, 9);
    } else {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        box(S, S, S, m, x + Math.sin(a) * (r * 1.04 - S / 2), h + 0.03, z + Math.cos(a) * (r * 1.04 - S / 2)).rotation.y = a;
      }
    }
    slits.forEach((a, i) => {
      const y = h * (0.45 + 0.13 * i);
      const rr = r * (1 - (0.1 * y) / h) * 0.96;
      box(0.014, 0.05, 0.02, C.ink, x + Math.sin(a) * rr, y, z + Math.cos(a) * rr).rotation.y = a;
    });
  };

  // Curtain walls with battlements: front left, front right, left, right, back
  box(0.23, 0.19, 0.05, C.stone, -0.215, 0, 0.26);
  merlons(-0.20, 0.26, -0.135, 0.26, 0.19, 2, C.stone);
  box(0.22, 0.19, 0.05, C.stone, 0.21, 0, 0.26);
  merlons(0.135, 0.26, 0.20, 0.26, 0.19, 2, C.stone);
  box(0.05, 0.19, 0.49, C.stoneDark, -0.32, 0, -0.005);
  merlons(-0.32, -0.13, -0.32, 0.105, 0.19, 5, C.stoneDark);
  box(0.05, 0.21, 0.53, C.stone, 0.31, 0, -0.005);
  merlons(0.31, -0.145, 0.31, 0.145, 0.21, 6, C.stone);
  box(0.60, 0.23, 0.05, C.stoneDark, 0, 0, -0.27);
  merlons(-0.18, -0.27, 0.17, -0.27, 0.23, 7, C.stoneDark);

  // The keep: tall square tower with a jutting parapet, windows, door and stair turret
  box(0.24, 0.46, 0.24, C.stoneLight, 0, 0, -0.13);
  box(0.26, 0.03, 0.26, C.stone, 0, 0.46, -0.13);
  crown(0, -0.13, 0.26, 0.26, 0.49, 4, 4, C.stoneLight);
  for (const x of [-0.04, 0.06]) box(0.025, 0.06, 0.014, C.ink, x, 0.30, -0.01);
  box(0.05, 0.08, 0.014, C.woodDark, 0.02, 0, -0.01);
  roundTower(-0.12, -0.01, 0.045, 0.54, C.stone, C.darkClay, [5.6, 0.6]);

  // Square tower at the back left
  box(0.17, 0.34, 0.17, C.stone, -0.30, 0, -0.25);
  box(0.185, 0.025, 0.185, C.stoneDark, -0.30, 0.34, -0.25);
  crown(-0.30, -0.25, 0.185, 0.185, 0.365, 3, 3, C.stone);
  box(0.014, 0.05, 0.02, C.ink, -0.385, 0.22, -0.25);
  box(0.02, 0.05, 0.014, C.ink, -0.30, 0.22, -0.335);

  // Gatehouse with the arched gateway, a banner and a plank bridge
  box(0.20, 0.25, 0.11, C.stoneLight, 0, 0, 0.27);
  crown(0, 0.27, 0.20, 0.11, 0.25, 4, 2, C.stoneLight);
  box(0.11, 0.09, 0.12, C.stoneDark, 0, 0, 0.27); // stone surround
  arch(0.11, 0.055, 0.12, C.stoneDark, 0, 0.09, 0.27);
  box(0.08, 0.09, 0.13, C.ink, 0, 0, 0.27); // dark opening
  arch(0.08, 0.04, 0.13, C.ink, 0, 0.09, 0.27);
  box(0.03, 0.045, 0.01, C.clay, 0, 0.165, 0.325);
  box(0.08, 0.006, 0.10, C.wood, 0, 0, 0.385);

  // Round towers: front left (roofed), front right (squat, open top), back right (tallest)
  roundTower(-0.33, 0.24, 0.10, 0.40, C.stone, C.darkClay, [5.5, 0.5, 4.3]);
  roundTower(0.32, 0.26, 0.085, 0.28, C.stoneLight, null, [0.4, 1.6]);
  roundTower(0.30, -0.27, 0.095, 0.56, C.stone, C.clay, [1.2, 2.6, 0.2]);
  cyl(0.004, 0.11, C.ink, 0.30, 0.77, -0.27, 5); // flagpole and honey flag
  box(0.055, 0.03, 0.004, C.honey, 0.33, 0.845, -0.27);

  // A few stones standing proud of the walls, for the rough hand-built look
  const stones = [
    [0.07, 0.10, -0.01, 0], [-0.05, 0.19, -0.01, 0], [0.03, 0.39, -0.01, 0],
    [-0.07, 0.17, 0.325, 0], [0.075, 0.06, 0.325, 0], [0.065, 0.20, 0.325, 0],
    [-0.10, 0.08, -0.295, 0], [0.12, 0.15, -0.295, 0], [-0.17, 0.11, 0.285, 0], [0.19, 0.07, 0.285, 0],
    [-0.345, 0.07, 0.02, 1], [-0.345, 0.13, -0.08, 1], [0.335, 0.09, 0.05, 1], [0.335, 0.15, -0.07, 1]
  ];
  stones.forEach(([x, y, z, onX], i) => {
    box(onX ? 0.012 : 0.036, 0.02, onX ? 0.036 : 0.012, i % 2 ? C.stoneDark : C.stoneLight, x, y, z);
  });
}

// winery: Millbrook Vineyards. Red gambrel barn, rows of vines, barrels.
function buildWinery(k) {
  const { box, cyl, pyramid, prism, skin, win, tree, part } = k;
  // Earth under the vineyard and a gravel path up the middle
  box(0.94, 0.008, 0.50, C.earth, 0, 0, 0.225);
  box(0.07, 0.011, 0.50, C.putty, 0, 0, 0.225);

  // The barn (its big doors face the vines)
  part(0, 0, -0.30, 0, () => {
    box(0.58, 0.02, 0.30, C.stone, 0, 0, 0);
    box(0.56, 0.17, 0.28, C.clay, 0, 0, 0);
    for (const x of [-0.28, 0.28]) for (const z of [-0.14, 0.14]) box(0.014, 0.17, 0.014, C.cream, x, 0, z);
    // Gambrel roof: barn-shaped end walls, then four roof slabs (steep below, shallow above)
    const [rise, run] = [0.19, 0.14];
    const [kneeZ, kneeY] = [run * 0.6, rise * 0.62];
    const a = Math.atan2(kneeY, run - kneeZ);
    const oz = 0.025 * Math.cos(a);
    const oy = 0.025 * Math.sin(a);
    part(0, 0.17, 0, 0, () => {
      prism(GAMBREL, 0.56, rise, 0.28, C.clay, 0, 0, 0);
      skin([[-run - oz, -oy], [-kneeZ, kneeY], [0, rise], [kneeZ, kneeY], [run + oz, -oy]], 0.61, 0.012, C.slate);
    });
    // Big double doors with cream frame, centre post and cross braces
    box(0.15, 0.115, 0.006, C.cream, 0, 0.02, 0.14);
    box(0.13, 0.105, 0.014, C.darkClay, 0, 0.02, 0.14);
    box(0.006, 0.105, 0.02, C.cream, 0, 0.02, 0.14);
    for (const s of [-1, 1]) box(0.006, 0.112, 0.02, C.cream, s * 0.06, 0.024, 0.14).rotation.z = s * 0.5;
    // Windows: front, back, and a loft window over two small ones at each end
    for (const x of [-0.2, 0.2]) win(x, 0.06, 0.14, 0.04, 0.05, false, C.cream);
    for (const x of [-0.18, 0, 0.18]) win(x, 0.06, -0.14, 0.04, 0.05, false, C.cream);
    for (const x of [-0.28, 0.28]) {
      win(x, 0.20, 0, 0.05, 0.06, true, C.cream);
      for (const z of [-0.07, 0.07]) win(x, 0.06, z, 0.035, 0.05, true, null);
    }
    // Cupola on the ridge with a weather vane
    box(0.07, 0.08, 0.07, C.cream, 0, 0.33, 0);
    box(0.082, 0.03, 0.035, C.ink, 0, 0.368, 0);
    box(0.035, 0.03, 0.082, C.ink, 0, 0.368, 0);
    pyramid(0.10, 0.05, C.slate, 0, 0.41, 0);
    cyl(0.003, 0.04, C.ink, 0, 0.455, 0, 5);
    box(0.03, 0.005, 0.004, C.ink, 0, 0.485, 0);
  });

  // Vine rows: green hedgerows on posts, running away from the barn
  [-0.42, -0.31, -0.20, -0.09, 0.09, 0.20, 0.31, 0.42].forEach((x, i) => {
    for (const z of [0.02, 0.225, 0.43]) box(0.01, 0.098, 0.01, C.wood, x, 0, z);
    box(0.03, i % 2 ? 0.046 : 0.052, 0.20, i % 2 ? C.vine : C.vineDark, x, 0.042, 0.125);
    box(0.03, i % 2 ? 0.052 : 0.046, 0.20, i % 2 ? C.vineDark : C.vine, x, 0.042, 0.33);
  });

  // Barrels by the barn doors: two standing, one on its side
  const barrel = (x, y, z) => part(x, y, z, 0, () => {
    cyl(0.022, 0.03, C.wood, 0, 0, 0, 9, 1.22);
    cyl(0.0268, 0.03, C.wood, 0, 0.03, 0, 9, 0.82);
    cyl(0.0258, 0.006, C.ink, 0, 0.008, 0, 9);
    cyl(0.0258, 0.006, C.ink, 0, 0.046, 0, 9);
  });
  barrel(0.15, 0, -0.115);
  barrel(0.215, 0, -0.10);
  barrel(-0.17, 0.027, -0.135).rotation.x = Math.PI / 2;

  tree(-0.40, -0.30, 0.30, true);
  tree(0.40, -0.33, 0.26, false);
  tree(0.41, -0.17, 0.22, true);
}

// aerodrome: Old Rhinebeck. Curved-roof hangar, grass strip, windsock, circling biplane.
function buildAerodrome(k) {
  const { root, mat, box, cyl, rod, ball, arch, win, tree, part } = k;
  // Grass strip with a mown centre and cream edge markers
  box(0.94, 0.008, 0.22, C.grass, 0, 0, 0.26);
  box(0.88, 0.011, 0.07, C.grassLight, 0, 0, 0.26);
  for (const x of [-0.42, -0.14, 0.14, 0.42]) for (const z of [0.165, 0.355]) box(0.03, 0.013, 0.012, C.cream, x, 0, z);

  // Hangar: low walls, curved roof with ribs, pale end panels, half-open doors
  part(-0.17, 0, -0.20, 0, () => {
    box(0.40, 0.10, 0.30, C.putty, 0, 0, 0);
    arch(0.43, 0.115, 0.33, C.darkClay, 0, 0.095, 0);
    arch(0.37, 0.09, 0.34, C.cream, 0, 0.10, 0);
    for (const z of [-0.1, 0, 0.1]) arch(0.442, 0.121, 0.012, C.clay, 0, 0.095, z);
    box(0.28, 0.085, 0.012, C.ink, 0, 0, 0.15);
    for (const s of [-1, 1]) box(0.08, 0.085, 0.016, C.wood, s * 0.125, 0, 0.154);
    for (const x of [-0.2, 0.2]) for (const z of [-0.07, 0.07]) win(x, 0.04, z, 0.04, 0.035, true, null);
  });

  // Windsock on a pole (the sock swings gently)
  cyl(0.006, 0.30, C.cream, 0.30, 0, -0.10, 6);
  const sock = part(0.30, 0.285, -0.10, 0, () => {
    cyl(0.024, 0.05, C.red, 0.006, 0, 0, 8, 0.75).rotation.z = -Math.PI / 2;
    cyl(0.018, 0.045, C.cream, 0.056, 0, 0, 8, 0.65).rotation.z = -Math.PI / 2;
    cyl(0.0117, 0.035, C.red, 0.101, 0, 0, 8, 0.6).rotation.z = -Math.PI / 2;
  });

  tree(0.40, -0.34, 0.32, true);
  tree(0.18, -0.36, 0.24, false);
  tree(-0.43, 0.02, 0.20, true);

  // The biplane, built nose toward its own +z
  let prop;
  const plane = part(0, 0, 0, 0, () => {
    box(0.032, 0.036, 0.12, C.red, 0, -0.018, 0.02); // fuselage
    box(0.024, 0.026, 0.075, C.red, 0, -0.01, -0.075); // slimmer tail end
    rod(0.018, 0.02, C.cream, 0, 0, 0.088, 'z'); // engine cowl
    // Lower and upper wings: cream with red tips
    box(0.14, 0.005, 0.042, C.cream, 0, -0.02, 0.035);
    box(0.156, 0.005, 0.046, C.cream, 0, 0.038, 0.045);
    for (const s of [-1, 1]) {
      box(0.02, 0.005, 0.042, C.red, s * 0.08, -0.02, 0.035);
      box(0.022, 0.005, 0.046, C.red, s * 0.089, 0.038, 0.045);
      // Struts between the wings and from fuselage to upper wing
      for (const z of [0.022, 0.056]) box(0.004, 0.058, 0.004, C.woodDark, s * 0.065, -0.018, z);
      box(0.003, 0.022, 0.003, C.woodDark, s * 0.012, 0.017, 0.045);
      // Undercarriage: leg and wheel
      box(0.004, 0.024, 0.004, C.ink, s * 0.024, -0.042, 0.05);
      rod(0.011, 0.006, C.ink, s * 0.03, -0.04, 0.05, 'x');
    }
    box(0.08, 0.004, 0.03, C.cream, 0, 0.008, -0.10); // tailplane
    box(0.004, 0.036, 0.03, C.red, 0, 0.012, -0.10); // fin
    ball(0.009, C.bark, 0, 0.024, -0.005); // pilot
    prop = part(0, 0, 0.10, 0, () => {
      rod(0.006, 0.012, mat('#8d8f8c', { metalness: 0.4, roughness: 0.7 }), 0, 0, 0, 'z', 6);
      box(0.012, 0.09, 0.003, C.woodDark, 0, -0.045, 0.004);
    });
  });
  plane.rotation.order = 'YXZ'; // turn to the heading first, then roll into the bank

  // Slow circle above the field, banked into the turn, propeller spinning
  root.userData.tick = (seconds) => {
    const a = seconds * 0.35;
    plane.position.set(Math.cos(a) * 0.42, 0.75 + Math.sin(seconds * 0.8) * 0.012, Math.sin(a) * 0.42);
    plane.rotation.y = -a;
    plane.rotation.z = 0.32;
    prop.rotation.z = seconds * 14;
    sock.rotation.y = Math.sin(seconds * 0.7) * 0.2;
  };
  root.userData.tick(0);
}

// retreat: Omega Institute. Round pavilion, two cabins, pond, trees.
function buildRetreat(k) {
  const { box, cyl, cone, ball, roof, win, tree, part } = k;
  // Round pavilion: stone base, cream wall, ring beam, low cone roof with a lantern
  part(-0.17, 0, -0.14, 0, () => {
    cyl(0.19, 0.02, C.stone, 0, 0, 0, 12);
    cyl(0.14, 0.12, C.cream, 0, 0.02, 0, 12);
    cyl(0.205, 0.012, C.putty, 0, 0.14, 0, 12);
    cone(0.215, 0.085, C.clay, 0, 0.152, 0, 12);
    cyl(0.035, 0.045, C.cream, 0, 0.215, 0, 8);
    cone(0.05, 0.035, C.darkClay, 0, 0.26, 0, 8);
    ball(0.008, C.honey, 0, 0.30, 0);
    for (let i = 0; i < 6; i++) {
      // Verandah post, and a window on the wall facet beside it
      const p = (i * Math.PI) / 3;
      const w = p + Math.PI / 4;
      box(0.012, 0.12, 0.012, C.wood, Math.sin(p) * 0.175, 0.02, Math.cos(p) * 0.175).rotation.y = p;
      box(0.04, 0.05, 0.012, C.glass, Math.sin(w) * 0.1352, 0.06, Math.cos(w) * 0.1352).rotation.y = w;
    }
    const d = Math.PI / 12; // the door faces the pond
    box(0.04, 0.085, 0.012, C.moss, Math.sin(d) * 0.1352, 0.02, Math.cos(d) * 0.1352).rotation.y = d;
  });

  // Small wooden cabin with a porch; front faces its own +z.
  const cabin = (x, z, rotY) => part(x, 0, z, rotY, () => {
    box(0.17, 0.012, 0.13, C.stone, 0, 0, 0);
    box(0.16, 0.085, 0.12, C.wood, 0, 0, 0);
    roof(0.16, 0.12, 0.06, C.darkClay, C.wood, 0, 0.085, 0);
    box(0.16, 0.014, 0.04, C.woodDark, 0, 0, 0.08); // porch deck
    box(0.026, 0.055, 0.012, C.cream, -0.03, 0.012, 0.06);
    win(0.035, 0.035, 0.06, 0.03, 0.03);
    win(0, 0.035, -0.06, 0.03, 0.03);
    box(0.022, 0.065, 0.022, C.stoneDark, 0.05, 0.11, -0.01); // chimney
  });
  cabin(0.30, -0.30, -0.3);
  cabin(-0.34, 0.24, 1.1);

  // Pond: flat blue disc with a sandy rim, a little dock and a few rocks
  cyl(0.14, 0.006, C.sand, 0.10, 0, 0.25, 14).scale.x = 0.21;
  cyl(0.13, 0.009, C.water, 0.10, 0, 0.25, 14).scale.x = 0.20;
  box(0.09, 0.006, 0.03, C.wood, -0.07, 0.013, 0.25);
  for (const z of [0.238, 0.262]) box(0.008, 0.024, 0.008, C.woodDark, -0.03, 0, z);
  ball(0.022, C.stone, 0.27, 0.012, 0.345, 0.55);
  ball(0.016, C.stoneDark, 0.305, 0.009, 0.31, 0.55);
  ball(0.018, C.stoneLight, -0.02, 0.01, 0.37, 0.55);
  // Stepping stones from the pavilion door to the pond
  for (const [x, z] of [[-0.10, 0.075], [-0.075, 0.11], [-0.045, 0.14]]) cyl(0.018, 0.005, C.putty, x, 0, z, 6);

  // Trees around the grounds: [x, z, height, fir?]
  const trees = [[-0.40, -0.36, 0.34, true], [0.05, -0.38, 0.26, false], [0.41, -0.08, 0.30, true],
    [0.42, 0.20, 0.22, false], [-0.10, 0.41, 0.24, true], [-0.43, 0.02, 0.20, false]];
  for (const t of trees) tree(...t);
}

// station: brick station house, platform canopy, two tracks, a train at the platform.
function buildStation(k) {
  const { root, mat, box, cyl, rod, ball, slab, roof, win, tree, part } = k;
  const steel = mat('#8d8f8c', { metalness: 0.4, roughness: 0.7 });
  const glow = mat('#f2d58a', { emissive: '#f2c14e', emissiveIntensity: 0.5 });
  const trainZ = 0.185; // centre line of the near track

  // Gravel bed with two tracks: sleepers and steel rails
  box(0.96, 0.012, 0.30, C.stoneDark, 0, 0, 0.27);
  for (const z of [trainZ, 0.345]) {
    for (let i = 0; i < 11; i++) box(0.02, 0.007, 0.09, C.woodDark, -0.45 + i * 0.09, 0.012, z);
    for (const s of [-1, 1]) box(0.96, 0.008, 0.007, steel, 0, 0.019, z + s * 0.028);
  }
  // Platform with a honey safety line along the edge
  box(0.84, 0.04, 0.14, C.stoneLight, 0, 0, 0.05);
  box(0.84, 0.003, 0.012, C.honey, 0, 0.04, 0.11);

  // Station house: brick walls, slate roof, a small front gable, two chimneys
  part(0, 0, -0.10, 0, () => {
    box(0.42, 0.045, 0.19, C.stone, 0, 0, 0);
    box(0.40, 0.15, 0.18, C.clay, 0, 0.04, 0);
    box(0.41, 0.014, 0.19, C.putty, 0, 0.176, 0);
    roof(0.40, 0.18, 0.085, C.slate, C.clay, 0, 0.19, 0, false, 0.025);
    roof(0.09, 0.12, 0.06, C.slate, C.clay, 0, 0.19, 0.045, true);
    rod(0.014, 0.012, C.glass, 0, 0.215, 0.09, 'z');
    for (const x of [-0.13, 0.13]) {
      box(0.03, 0.07, 0.03, C.darkClay, x, 0.25, 0);
      box(0.038, 0.008, 0.038, C.ink, x, 0.32, 0);
    }
    // Doors and windows on the platform side and the road side, one window each end
    for (const z of [-0.09, 0.09]) {
      box(0.059, 0.092, 0.006, C.putty, 0, 0.045, z);
      box(0.045, 0.085, 0.012, C.moss, 0, 0.045, z);
      for (const x of [-0.15, -0.075, 0.075, 0.15]) win(x, 0.075, z, 0.04, 0.055, false, z > 0 ? C.putty : null);
    }
    for (const x of [-0.2, 0.2]) win(x, 0.075, 0, 0.045, 0.055, true);
  });

  // Canopy over the platform: sloping moss roof on cream posts with a valance
  slab(0.74, -0.012, 0.165, 0.135, 0.145, 0.01, C.moss);
  for (const x of [-0.33, -0.165, 0, 0.165, 0.33]) box(0.01, 0.112, 0.01, C.cream, x, 0.04, 0.10);
  for (const x of [-0.33, 0.33]) box(0.01, 0.125, 0.01, C.cream, x, 0.04, 0);
  box(0.74, 0.016, 0.005, C.cream, 0, 0.133, 0.134);
  // Benches and lamps on the platform
  for (const x of [-0.28, 0.28]) {
    box(0.06, 0.016, 0.02, C.wood, x, 0.04, 0);
    box(0.06, 0.032, 0.005, C.woodDark, x, 0.04, -0.011);
  }
  for (const x of [-0.39, 0.39]) {
    cyl(0.004, 0.11, C.ink, x, 0.04, 0.03, 5);
    ball(0.01, glow, x, 0.155, 0.03);
  }

  // Train: wheels and bogies are the same under every vehicle
  const bogies = (x, len) => {
    for (const s of [-1, 1]) {
      const bx = x + s * (len / 2 - 0.045);
      box(0.055, 0.014, 0.05, C.ink, bx, 0.033, trainZ);
      for (const w of [-0.016, 0.016]) rod(0.011, 0.064, C.ink, bx + w, 0.038, trainZ, 'z');
    }
  };
  // Two silver coaches with a dark window band and a clay stripe
  for (const x of [-0.25, -0.02]) {
    bogies(x, 0.215);
    box(0.215, 0.058, 0.068, C.silver, x, 0.046, trainZ);
    box(0.19, 0.02, 0.074, C.glass, x, 0.073, trainZ);
    box(0.221, 0.007, 0.074, C.clay, x, 0.057, trainZ);
    box(0.205, 0.008, 0.056, C.slate, x, 0.104, trainZ);
    box(0.02, 0.008, 0.012, C.ink, x + 0.115, 0.05, trainZ); // coupling
  }
  // Locomotive at the front (right-hand end): frame, engine hood, cab, nose
  const lx = 0.205;
  bogies(lx, 0.20);
  box(0.20, 0.012, 0.066, C.ink, lx, 0.046, trainZ);
  box(0.135, 0.05, 0.064, C.clay, lx - 0.03, 0.058, trainZ);
  box(0.13, 0.008, 0.07, C.cream, lx - 0.03, 0.076, trainZ);
  box(0.13, 0.006, 0.05, C.ink, lx - 0.03, 0.108, trainZ);
  for (const x of [-0.06, -0.01]) cyl(0.012, 0.006, C.slate, lx + x, 0.114, trainZ, 8);
  box(0.05, 0.06, 0.068, C.clay, lx + 0.065, 0.058, trainZ);
  box(0.056, 0.006, 0.072, C.ink, lx + 0.065, 0.118, trainZ);
  box(0.025, 0.018, 0.074, C.glass, lx + 0.068, 0.092, trainZ);
  box(0.006, 0.02, 0.056, C.glass, lx + 0.095, 0.092, trainZ);
  box(0.012, 0.028, 0.064, C.cream, lx + 0.094, 0.058, trainZ);
  box(0.006, 0.008, 0.012, glow, lx + 0.10, 0.07, trainZ); // headlight

  // Signal between the tracks; its red lamp glows slowly on and off
  const lamp = mat('#d8402f', { emissive: '#ff3b1f', emissiveIntensity: 1 });
  cyl(0.006, 0.20, C.ink, 0.43, 0, 0.265, 6);
  box(0.03, 0.06, 0.02, C.ink, 0.43, 0.19, 0.265);
  rod(0.008, 0.038, lamp, 0.43, 0.232, 0.265, 'x');
  rod(0.008, 0.038, mat('#3f7a4a'), 0.43, 0.208, 0.265, 'x');
  root.userData.tick = (seconds) => {
    lamp.emissiveIntensity = 0.2 + 1.4 * (0.5 + 0.5 * Math.sin(seconds * 2));
  };

  tree(-0.32, -0.32, 0.30, true);
  tree(0.33, -0.31, 0.26, false);
  tree(-0.08, -0.34, 0.20, false);
}

// Fallback for an unknown kind: a small stone obelisk.
function buildMarker(k) {
  k.box(0.20, 0.04, 0.20, C.stoneDark, 0, 0, 0);
  k.box(0.10, 0.46, 0.10, C.stoneLight, 0, 0.04, 0);
  k.pyramid(0.10, 0.10, C.stone, 0, 0.50, 0);
}

const BUILDERS = {
  house: buildHouse, town: buildTown, castle: buildCastle, winery: buildWinery,
  aerodrome: buildAerodrome, retreat: buildRetreat, station: buildStation
};

// Build the miniature for one kind of place. Returns a THREE.Group.
// If it moves, group.userData.tick(seconds) is set; call it every frame.
export function makeMiniature(THREE, kind) {
  const k = makeKit(THREE);
  const build = Object.hasOwn(BUILDERS, kind) ? BUILDERS[kind] : buildMarker;
  build(k);
  k.root.name = `miniature-${kind}`;
  return k.root;
}
