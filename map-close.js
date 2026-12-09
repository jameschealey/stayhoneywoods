// The close view of a place on the 3D map: a square of land built like a game world instead of
// laid with a photograph. The ground is made of real materials (grass, forest floor, gravel)
// coloured from the aerial photograph; the roads are real surfaces with their lines; the trees are
// pictures of scanned trees that turn to face the camera; the buildings come from map-houses.js.
// map.js fetches this file, and the place's data, the first time the camera comes close.
//
// Everything is placed in the map's own measure (kilometres, x east, z south, y up). The data for a
// place is in metres from the middle of its square, so `east(x)` and `south(z)` convert.
//
// `world` gives: `renderer`; `data` (from map-close-NAME.js); `pictures` (heights, ground, tint,
// woods, and the list `surfaces`); `trees` (the kit from map-trees.js); `around` (the edges of the
// wider photograph the square sits in); `centre` (the middle of the square on the map); `lift(x, z)`
// (the map's own coarse height there, in kilometres); `surface(x, z)` (the height of the photograph
// laid around the square); `taller` (how much heights are exaggerated); `shade(material)` (adds
// cloud shadows); `makeHouses`; `shared` (a store kept between places, for what they have in
// common); `warm(group)` (gets the graphics card ready to draw a group, and promises to say when
// it is); `shown()` (called once the whole square is on show); and `small` (true on phones). The
// answer comes as a promise, because the building is done in short turns, so that the map keeps
// moving meanwhile.

// The surfaces, in the order map-houses.js numbers them. `size` is how many metres one copy of the
// picture covers; `colour` is the material's own average colour (printed by tools/make-surfaces.py).
export const GROUND = [
  { name: 'lawn', size: 3.4 }, { name: 'meadow', size: 4.6 }, { name: 'forest', size: 4.0 }, { name: 'gravel', size: 3.0 }, { name: 'asphalt', size: 4.0 }
];
export const WALLS = [
  { name: 'clapboard', size: 2.4, colour: [1, 1, 1] }, { name: 'siding', size: 2.2, colour: [1, 1, 1] },
  { name: 'brick', size: 1.9, colour: [0.153, 0.098, 0.081] }, { name: 'stone', size: 2.2, colour: [0.105, 0.092, 0.075] },
  { name: 'shingle', size: 2.6, colour: [1, 1, 1] }, { name: 'tile', size: 2.6, colour: [1, 1, 1] }, { name: 'bark', size: 2.0, colour: [0.126, 0.103, 0.062] }
];
export async function makeClose(THREE, world) {
  // Building a square takes a second or two of work, so it is done in turns of a few thousandths of a
  // second, with a rest after each for the map to draw its next picture.
  function rest() { return new Promise(function (go) { setTimeout(go, 0); }); }
  let turnBegan = performance.now();
  function turnOver() { return performance.now() - turnBegan > 6; }
  async function breathe() { await rest(); turnBegan = performance.now(); }
  const data = world.data, half = data.half, taller = world.taller, small = world.small;
  const group = new THREE.Group();
  const sharpest = world.renderer.capabilities.getMaxAnisotropy();
  function east(x) { return world.centre.x + x / 1000; }
  function south(z) { return world.centre.z + z / 1000; }
  function chance(a, b) { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); }
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  // 1. Read the pictures that hold numbers: the heights (already unpacked by map.js, so that every
  // value is exactly as stored) and what covers the ground.
  function read(image, width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    pen.drawImage(image, 0, 0, width, height);
    return pen.getImageData(0, 0, width, height).data;
  }
  const H = data.across, STEP = data.step;
  const packed = world.pictures.heights.data, metres = new Float32Array(H * H);      // three bytes a point, unpacked by map.js
  for (let n = 0; n < H * H; n++) metres[n] = data.low + (packed[n * 3] * 256 + packed[n * 3 + 1]) / 10;
  const N = data.ground, cover = read(world.pictures.ground, N, N);
  // The surveyed height of the land, in true metres, at a point of the square.
  function surveyed(x, z) {
    const fx = Math.min(Math.max((x + half) / STEP, 0), H - 1.001), fz = Math.min(Math.max((z + half) / STEP, 0), H - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j, at = j * H + i;
    return (metres[at] * (1 - a) + metres[at + 1] * a) * (1 - b) + (metres[at + H] * (1 - a) + metres[at + H + 1] * a) * b;
  }
  function covering(x, z, channel) {      // 0 trees, 1 dry grass, 2 bare ground: each from 0 to 1
    const px = Math.min(Math.max(Math.round((x + half) / (2 * half) * (N - 1)), 0), N - 1), pz = Math.min(Math.max(Math.round((z + half) / (2 * half) * (N - 1)), 0), N - 1);
    return cover[(pz * N + px) * 4 + channel] / 255;
  }
  // Where a point of the square stands on the map, for something `h` true metres above sea level.
  // Near the rim the square's own finer heights give way to the photograph laid around it, so the two meet.
  const RIM = 40, EASE = 90;
  function inFrom(x, z) { return half - Math.max(Math.abs(x), Math.abs(z)); }      // metres in from the rim
  function high(x, z, h) {
    const X = east(x), Z = south(z), t = clamp((inFrom(x, z) - RIM) / EASE), own = t * t * (3 - 2 * t);
    return world.surface(X, Z) - 0.0003 + own * (h * taller / 1000 - world.lift(X, Z));
  }
  function land(x, z) {
    const h = surveyed(x, z), y = high(x, z, h);
    if (h > -0.4) return y;
    // The bed of the tidal river: near the rim it is kept under the water instead of rising to meet the photograph.
    const t = clamp((inFrom(x, z) - RIM) / EASE);
    return y - (1 - t * t * (3 - 2 * t)) * 0.002;
  }

  // 2. The surface pictures, stacked into two piles the graphics card can pick from by number.
  async function pile(names, kind, size) {
    const stack = new Uint8Array(size * size * 4 * names.length);
    for (let n = 0; n < names.length; n++) {
      stack.set(read(world.pictures.surfaces[names[n].name + '-' + kind], size, size), n * size * size * 4);
      await breathe();
    }
    const made = new THREE.DataArrayTexture(stack, size, size, names.length);
    made.format = THREE.RGBAFormat; made.type = THREE.UnsignedByteType;
    made.wrapS = made.wrapT = THREE.RepeatWrapping;
    made.minFilter = THREE.LinearMipmapLinearFilter; made.magFilter = THREE.LinearFilter;
    made.generateMipmaps = true; made.anisotropy = sharpest;
    made.needsUpdate = true;
    world.renderer.initTexture(made);      // hand it to the graphics card now, on its own, not all four in the square's first picture
    await breathe();
    return made;
  }
  // They are the same for every place, so they are made once and kept in `world.shared`.
  const groundSize = small ? 512 : 1024, wallSize = small ? 256 : 512, kept = world.shared;
  if (!kept.piles) kept.piles = [await pile(GROUND, 'detail', groundSize), await pile(GROUND, 'relief', groundSize), await pile(WALLS, 'detail', wallSize), await pile(WALLS, 'relief', wallSize)];
  const groundDetail = kept.piles[0], groundRelief = kept.piles[1], wallDetail = kept.piles[2], wallRelief = kept.piles[3];
  await breathe();
  function flat(image, coloured) {
    const made = new THREE.Texture(image);
    if (coloured) made.colorSpace = THREE.SRGBColorSpace;
    made.flipY = false; made.anisotropy = sharpest;
    made.needsUpdate = true;
    return made;
  }
  const coverMap = flat(world.pictures.ground, false), tintMap = flat(world.pictures.tint, true);

  // Adds to one of three.js's own materials. `vertex` and `fragment` are lists of [find, put] pairs.
  function taught(material, key, uniforms, vertex, fragment) {
    const before = material.onBeforeCompile;
    material.onBeforeCompile = function (program) {
      if (before) before(program);
      Object.keys(uniforms).forEach(function (name) { program.uniforms[name] = uniforms[name]; });
      vertex.forEach(function (swap) { program.vertexShader = program.vertexShader.replace(swap[0], swap[1]); });
      fragment.forEach(function (swap) { program.fragmentShader = program.fragmentShader.replace(swap[0], swap[1]); });
    };
    material.customProgramCacheKey = function () { return key; };
    return material;
  }
  // Shared pieces of shader. A surface is read twice, close and broad, and the broad copy takes over
  // with distance, which hides the way a small picture repeats.
  const SURFACE = 'vec3 surface(highp sampler2DArray pile, vec2 at, float size, float layer, float broad) {\n' +
    '  return mix(texture(pile, vec3(at / size, layer)).rgb, texture(pile, vec3(at.yx / (size * 4.7) + 0.37, layer)).rgb, broad);\n}\n';

  // 3. The ground.
  const stride = small ? 2 : 1, G = Math.floor((H - 1) / stride) + 1;
  const spots = new Float32Array(G * G * 3), slopes = new Float32Array(G * G * 3), local = new Float32Array(G * G * 2), joins = new Uint32Array((G - 1) * (G - 1) * 6);
  let filled = 0;
  const reach = STEP * stride;
  for (let j = 0; j < G; j++) {            // first every point's height
    for (let i = 0; i < G; i++) spots[(j * G + i) * 3 + 1] = land(i * reach - half, j * reach - half);
    if (turnOver()) await breathe();
  }
  for (let j = 0; j < G; j++) {            // then its place, and which way the land leans there, from its neighbours' heights
    for (let i = 0; i < G; i++) {
      const x = i * reach - half, z = j * reach - half, at = j * G + i;
      spots[at * 3] = east(x); spots[at * 3 + 2] = south(z);
      const west = Math.max(i - 1, 0), eastward = Math.min(i + 1, G - 1), north = Math.max(j - 1, 0), southward = Math.min(j + 1, G - 1);
      const sx = (spots[(j * G + west) * 3 + 1] - spots[(j * G + eastward) * 3 + 1]) / ((eastward - west) * reach / 1000);
      const sz = (spots[(north * G + i) * 3 + 1] - spots[(southward * G + i) * 3 + 1]) / ((southward - north) * reach / 1000), size = Math.hypot(sx, 1, sz);
      slopes[at * 3] = sx / size; slopes[at * 3 + 1] = 1 / size; slopes[at * 3 + 2] = sz / size;
      local[at * 2] = x; local[at * 2 + 1] = z;
      if (i && j) {
        joins[filled++] = at - G - 1; joins[filled++] = at - 1; joins[filled++] = at - G;
        joins[filled++] = at - G; joins[filled++] = at - 1; joins[filled++] = at;
      }
    }
    if (turnOver()) await breathe();
  }
  const sheet = new THREE.BufferGeometry();
  sheet.setAttribute('position', new THREE.BufferAttribute(spots, 3));
  sheet.setAttribute('normal', new THREE.BufferAttribute(slopes, 3));
  sheet.setAttribute('local', new THREE.BufferAttribute(local, 2));
  sheet.setIndex(new THREE.BufferAttribute(joins, 1));
  const groundUniforms = {
    uCover: { value: coverMap }, uTint: { value: tintMap }, uDetail: { value: groundDetail }, uRelief: { value: groundRelief },
    uSpan: { value: half * 2 }, uFloor: { value: new THREE.Color(0.060, 0.050, 0.026) }
  };
  const groundPaint = taught(world.shade(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 })), 'close-ground', groundUniforms, [
    ['#include <common>', '#include <common>\nattribute vec2 local; varying vec2 vLocal;'],
    ['#include <begin_vertex>', '#include <begin_vertex>\n  vLocal = local;']
  ], [
    ['#include <common>', '#include <common>\nvarying vec2 vLocal; uniform sampler2D uCover; uniform sampler2D uTint; uniform highp sampler2DArray uDetail; uniform highp sampler2DArray uRelief; uniform float uSpan; uniform vec3 uFloor;\n' + SURFACE +
      'vec3 groundLean; float groundRough;'],
    ['#include <map_fragment>',
      '  vec2 onSquare = vLocal / uSpan + 0.5;\n' +
      '  vec3 cover = texture2D(uCover, onSquare).rgb, tinted = texture2D(uTint, onSquare).rgb;\n' +
      '  float broad = smoothstep(50.0, 380.0, length(vViewPosition) * 1000.0);\n' +
      '  float woods = smoothstep(0.30, 0.72, cover.r), bare = smoothstep(0.42, 0.80, cover.b) * (1.0 - woods), dry = smoothstep(0.30, 0.95, cover.g) * (1.0 - woods) * (1.0 - bare);\n' +
      '  vec3 grass = mix(surface(uDetail, vLocal, ' + GROUND[0].size.toFixed(1) + ', 0.0, broad), surface(uDetail, vLocal, ' + GROUND[1].size.toFixed(1) + ', 1.0, broad), dry);\n' +
      '  float glare = max(dot(tinted, vec3(0.3, 0.6, 0.1)) - 0.16, 0.0);\n' +                  // roofs and concrete in the photograph are too bright to stand for ground
      '  tinted /= 1.0 + glare * 7.0;\n' +
      '  vec3 paint = tinted * grass * 2.0;\n' +
      '  vec3 earth = mix(tinted, vec3(0.17, 0.16, 0.14), 0.55);\n' +
      '  paint = mix(paint, earth * surface(uDetail, vLocal, ' + GROUND[3].size.toFixed(1) + ', 3.0, broad) * 2.0, bare);\n' +
      '  paint = mix(paint, mix(uFloor, tinted * 0.32, 0.35) * surface(uDetail, vLocal, ' + GROUND[2].size.toFixed(1) + ', 2.0, broad) * 2.0, woods);\n' +
      '  diffuseColor.rgb = paint;\n' +
      '  vec3 leanGrass = texture(uRelief, vec3(vLocal / ' + GROUND[0].size.toFixed(1) + ', 0.0)).rgb, leanBare = texture(uRelief, vec3(vLocal / ' + GROUND[3].size.toFixed(1) + ', 3.0)).rgb, leanWoods = texture(uRelief, vec3(vLocal / ' + GROUND[2].size.toFixed(1) + ', 2.0)).rgb;\n' +
      '  groundLean = mix(mix(leanGrass, leanBare, bare), leanWoods, woods);\n' +
      '  groundRough = mix(1.0, groundLean.b, 1.0 - broad);\n' +
      '  groundLean.xy = (groundLean.xy * 2.0 - 1.0) * (1.0 - broad) * 0.9;'],
    ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(groundRough, 0.55, 1.0);'],
    ['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(normal + mat3(viewMatrix) * vec3(groundLean.x, 0.0, -groundLean.y));']
  ]);
  const ground = new THREE.Mesh(sheet, groundPaint);
  ground.receiveShadow = true; ground.castShadow = true;
  ground.frustumCulled = false;
  group.add(ground);

  await breathe();

  // 4. The roads: ribbons of asphalt or gravel that lie on the levelled land, with painted lines on the
  // main road. A railway is laid the same way: a bed of stones with sleepers and two rails.
  const KINDS = { main: 0, road: 1, drive: 2, track: 3, path: 4, rail: 5 };
  const roadSpots = [], roadLay = [], roadKind = [], roadNormals = [], roadJoins = [];
  data.roads.slice().sort(function (a, b) { return a.wide - b.wide; }).forEach(function (road, number) {      // the widest are laid last, on top
    const count = road.points.length / 2;
    // A drive may be asphalt or gravel: decide once for each.
    let kind = KINDS[road.kind];
    if (road.kind === 'drive' && chance(road.points[0], road.points[1]) < 0.6) kind = 2.5;      // 2.5: a gravel drive
    let along = 0;
    for (let k = 0; k < count; k++) {
      const x = road.points[k * 2], z = road.points[k * 2 + 1];
      const bx = road.points[Math.max(k - 1, 0) * 2], bz = road.points[Math.max(k - 1, 0) * 2 + 1], ax = road.points[Math.min(k + 1, count - 1) * 2], az = road.points[Math.min(k + 1, count - 1) * 2 + 1];
      const dx = ax - bx, dz = az - bz, length = Math.hypot(dx, dz) || 1, sx = -dz / length, sz = dx / length;
      if (k) along += Math.hypot(x - road.points[k * 2 - 2], z - road.points[k * 2 - 1]);
      const wide = road.wide / 2 + 0.5, base = roadSpots.length / 3;      // half a metre of soft edge each side
      for (let side = -1; side <= 1; side += 2) {
        const px = x + sx * wide * side, pz = z + sz * wide * side;
        roadSpots.push(east(px), high(px, pz, road.high[k]) + 0.00004 + number * 0.000001, south(pz));
        roadNormals.push(0, 1, 0);
        roadLay.push(side * wide, along, px, pz);
        roadKind.push(kind, road.wide / 2);
      }
      if (k) roadJoins.push(base - 2, base, base - 1, base - 1, base, base + 1);
    }
  });
  const roadShape = new THREE.BufferGeometry();
  roadShape.setAttribute('position', new THREE.Float32BufferAttribute(roadSpots, 3));
  roadShape.setAttribute('normal', new THREE.Float32BufferAttribute(roadNormals, 3));
  roadShape.setAttribute('lay', new THREE.Float32BufferAttribute(roadLay, 4));
  roadShape.setAttribute('kind', new THREE.Float32BufferAttribute(roadKind, 2));
  roadShape.setIndex(roadJoins);
  const roadPaint = taught(world.shade(new THREE.MeshStandardMaterial({
    roughness: 0.9, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
  })), 'close-road', { uDetail: { value: groundDetail }, uRelief: { value: groundRelief }, uTint: { value: tintMap }, uSpan: { value: half * 2 } }, [
    ['#include <common>', '#include <common>\nattribute vec4 lay; attribute vec2 kind; varying vec4 vLay; varying vec2 vKind;'],
    ['#include <begin_vertex>', '#include <begin_vertex>\n  vLay = lay; vKind = kind;']
  ], [
    ['#include <common>', '#include <common>\nvarying vec4 vLay; varying vec2 vKind; uniform highp sampler2DArray uDetail; uniform highp sampler2DArray uRelief; uniform sampler2D uTint; uniform float uSpan;\n' + SURFACE + 'vec3 roadLean;'],
    ['#include <map_fragment>',
      '  float off = abs(vLay.x), halfWide = vKind.y, broad = smoothstep(50.0, 380.0, length(vViewPosition) * 1000.0);\n' +
      '  vec3 tar = surface(uDetail, vLay.zw, ' + GROUND[4].size.toFixed(1) + ', 4.0, broad), stones = surface(uDetail, vLay.zw, ' + GROUND[3].size.toFixed(1) + ', 3.0, broad);\n' +
      '  vec3 worn = texture2D(uTint, vLay.zw / uSpan + 0.5).rgb;\n' +
      '  bool gravelled = vKind.x > 2.2;\n' +
      '  vec3 paint = gravelled ? mix(vec3(0.30, 0.27, 0.23), worn, 0.45) * stones * 2.0 : vec3(0.062, 0.062, 0.066) * (vKind.x < 0.5 ? 1.0 : 1.25) * tar * 2.0;\n' +
      '  float wear = tar.g;\n' +                                        // the pattern doubles as wear on the paint
      '  if (vKind.x < 0.5) {\n' +                                       // the main road: two yellow lines down the middle, a white line at each edge
      '    float yellow = (1.0 - smoothstep(0.045, 0.075, abs(off - 0.14))) * smoothstep(0.25, 0.5, wear + 0.25);\n' +
      '    float white = (1.0 - smoothstep(0.05, 0.08, abs(off - (halfWide - 0.45)))) * smoothstep(0.3, 0.55, wear + 0.2);\n' +
      '    paint = mix(paint, vec3(0.72, 0.50, 0.06), yellow * 0.9);\n' +
      '    paint = mix(paint, vec3(0.74, 0.74, 0.72), white * 0.85);\n' +
      '  }\n' +
      '  if (vKind.x > 4.5) {\n' +                                       // a railway: grey stones, dark sleepers, two bright rails
      '    paint = vec3(0.19, 0.18, 0.17) * stones * 2.0;\n' +
      '    float sleeper = step(off, 1.3) * step(fract(vLay.y / 0.62), 0.36) * (1.0 - broad);\n' +
      '    paint = mix(paint, vec3(0.055, 0.045, 0.035), sleeper * 0.85);\n' +
      '    paint = mix(paint, vec3(0.34, 0.33, 0.32), 1.0 - smoothstep(0.035, 0.07, abs(off - 0.72)));\n' +
      '  }\n' +
      '  if (vKind.x > 2.9 && vKind.x < 3.5) paint = mix(paint, worn * 0.8, (1.0 - smoothstep(0.1, 0.5, off)) * 0.7);\n' +      // a farm track: grass up the middle
      '  float ragged = (stones.g - 0.5) * (gravelled ? 0.9 : 0.25);\n' +
      '  diffuseColor = vec4(paint, 1.0 - smoothstep(halfWide - 0.12 + ragged, halfWide + 0.38 + ragged, off));\n' +
      '  roadLean = texture(uRelief, vec3(vLay.zw / ' + GROUND[4].size.toFixed(1) + ', gravelled ? 3.0 : 4.0)).rgb;'],
    ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(mix(1.0, roadLean.b * 0.92, 1.0 - broad), 0.5, 1.0);'],
    ['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(normal + mat3(viewMatrix) * vec3(roadLean.x * 2.0 - 1.0, 0.0, 1.0 - roadLean.y * 2.0) * (1.0 - broad) * 0.7);']
  ]);
  const roads = new THREE.Mesh(roadShape, roadPaint);
  roads.receiveShadow = true;
  roads.frustumCulled = false;
  roads.renderOrder = 1;
  group.add(roads);

  await breathe();

  // 5. Water: each pond is a level sheet over a dished bed, so only the pond shows; the creek is a ribbon.
  const ripples = (function () {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const pen = canvas.getContext('2d'), image = pen.createImageData(128, 128), turn = Math.PI * 2 / 128;
    function wave(px, py) { return Math.sin((px * 5 + py * 3) * turn) + Math.sin((py * 7 - px * 3) * turn) * 0.8 + Math.sin((px * 11 + py * 2) * turn) * 0.5 + Math.sin((px * 4 - py * 9) * turn) * 0.4; }
    for (let py = 0; py < 128; py++) {
      for (let px = 0; px < 128; px++) {
        const n = (py * 128 + px) * 4;
        image.data[n] = 128 + (wave(px + 1, py) - wave(px - 1, py)) * 60; image.data[n + 1] = 128 + (wave(px, py + 1) - wave(px, py - 1)) * 60;
        image.data[n + 2] = 255; image.data[n + 3] = 255;
      }
    }
    pen.putImageData(image, 0, 0);
    const made = new THREE.CanvasTexture(canvas);
    made.wrapS = made.wrapT = THREE.RepeatWrapping;
    return made;
  })();
  const waterSpots = [], waterLay = [], waterJoins = [];
  data.waters.forEach(function (pond) {
    const b = pond.box, mx = (b[0] + b[2]) / 2, mz = (b[1] + b[3]) / 2, y = high(mx, mz, pond.level), base = waterSpots.length / 3;
    [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].forEach(function (corner) {
      waterSpots.push(east(corner[0]), y, south(corner[1]));
      waterLay.push(corner[0] / 14, corner[1] / 14);
    });
    waterJoins.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  });
  data.streams.forEach(function (stream) {
    const count = stream.points.length / 2;
    for (let k = 0; k < count; k++) {
      const x = stream.points[k * 2], z = stream.points[k * 2 + 1];
      const bx = stream.points[Math.max(k - 1, 0) * 2], bz = stream.points[Math.max(k - 1, 0) * 2 + 1], ax = stream.points[Math.min(k + 1, count - 1) * 2], az = stream.points[Math.min(k + 1, count - 1) * 2 + 1];
      const dx = ax - bx, dz = az - bz, length = Math.hypot(dx, dz) || 1, wide = stream.wide / 2 + 1.5, base = waterSpots.length / 3;
      for (let side = -1; side <= 1; side += 2) {
        const px = x - dz / length * wide * side, pz = z + dx / length * wide * side;
        waterSpots.push(east(px), high(px, pz, stream.high[k]), south(pz));
        waterLay.push(px / 14, pz / 14);
      }
      if (k) waterJoins.push(base - 2, base, base - 1, base - 1, base, base + 1);
    }
  });
  const waterShape = new THREE.BufferGeometry();
  waterShape.setAttribute('position', new THREE.Float32BufferAttribute(waterSpots, 3));
  waterShape.setAttribute('uv', new THREE.Float32BufferAttribute(waterLay, 2));
  waterShape.setIndex(waterJoins);
  waterShape.computeVertexNormals();
  const water = new THREE.Mesh(waterShape, new THREE.MeshPhysicalMaterial({
    color: 0x1a3640, roughness: 0.14, metalness: 0, envMapIntensity: 1.6, specularIntensity: 0.4, side: THREE.DoubleSide,       // close to the far water's colour, so the two meet quietly
    normalMap: ripples, normalScale: new THREE.Vector2(0.05, 0.05), transparent: true, opacity: 0.93
  }));
  water.receiveShadow = true;
  water.frustumCulled = false;
  group.add(water);

  await breathe();

  // 6. The buildings, from map-houses.js. They are worked out in metres and then set down on the map.
  // They are made a street's worth at a time, which keeps the map moving and lets the graphics card
  // skip the streets out of view, and at first without their finest parts (window bars, shutters, porch
  // rails). Those are added to the streets the camera comes close to: see `refine` below.
  function nearestRoad(x, z) {
    let best = 1e9, way = null;
    data.roads.forEach(function (road) {
      if (road.kind === 'path' || road.kind === 'track' || road.kind === 'rail') return;
      for (let k = 0; k < road.points.length; k += 2) {
        const far = Math.hypot(road.points[k] - x, road.points[k + 1] - z);
        if (far < best) { best = far; way = [(road.points[k] - x) / (far || 1), (road.points[k + 1] - z) / (far || 1)]; }
      }
    });
    return best < 120 ? way : null;
  }
  const listed = data.buildings.map(function (building) {
    const outline = [];
    for (let k = 0; k < building.outline.length; k += 2) outline.push([building.outline[k], building.outline[k + 1]]);
    return { outline: outline, kind: building.kind || undefined, levels: building.levels ? Number(building.levels) : undefined, name: building.name };
  });
  function block(building) { return Math.floor((building.outline[0][0] + half) / 200) + Math.floor((building.outline[0][1] + half) / 200) * 64; }     // which 200 metre square it stands in
  listed.sort(function (a, b) { return block(a) - block(b); });       // so that the buildings made together are neighbours
  function shapesOf(buildings, fine) {
    return world.makeHouses(THREE, {
      buildings: buildings,
      ground: function (x, z) { return land(x, z) * 1000; },       // the map's height there, as metres
      facing: nearestRoad,
      small: !fine
    });
  }
  const wallColours = WALLS.map(function (wall) { return new THREE.Vector3(wall.colour[0], wall.colour[1], wall.colour[2]); });
  const wallPaint = taught(world.shade(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 })), 'close-walls',
    { uDetail: { value: wallDetail }, uRelief: { value: wallRelief }, uColours: { value: wallColours }, uSizes: { value: WALLS.map(function (wall) { return wall.size; }) } }, [
      ['#include <common>', '#include <common>\nattribute float layer; attribute vec3 tint; varying float vLayer; varying vec3 vTint; varying vec2 vLay;'],
      ['#include <begin_vertex>', '#include <begin_vertex>\n  vLayer = layer; vTint = tint; vLay = uv;']
    ], [
      ['#include <common>', '#include <common>\nvarying float vLayer; varying vec3 vTint; varying vec2 vLay; uniform highp sampler2DArray uDetail; uniform highp sampler2DArray uRelief; uniform vec3 uColours[' + WALLS.length + ']; uniform float uSizes[' + WALLS.length + '];\nvec3 wallLean; float wallRough;'],
      ['#include <map_fragment>',
        '  int which = int(vLayer + 0.5) - 5;\n' +
        '  wallLean = vec3(0.5, 0.5, 0.85); wallRough = 0.85;\n' +
        '  if (which >= 0 && which < ' + WALLS.length + ') {\n' +                  // a pictured surface: clapboard, brick, shingles and so on
        '    vec2 at = vLay / uSizes[which];\n' +
        '    diffuseColor.rgb = vTint * uColours[which] * texture(uDetail, vec3(at, float(which))).rgb * 2.0;\n' +
        '    wallLean = texture(uRelief, vec3(at, float(which))).rgb; wallRough = wallLean.b;\n' +
        '  } else if (which == 8) {\n' +                                           // a metal roof: plain paint with a raised seam every 40 cm
        '    float seam = abs(fract(vLay.x / 0.4) - 0.5);\n' +
        '    diffuseColor.rgb = vTint * (0.86 + 0.14 * smoothstep(0.40, 0.47, seam));\n' +
        '    wallLean.x = 0.5 + (smoothstep(0.38, 0.44, seam) - smoothstep(0.44, 0.5, seam)) * 0.35 * sign(fract(vLay.x / 0.4) - 0.5); wallRough = 0.42;\n' +
        '  } else {\n' +                                                           // plain paint: trim, doors, posts
        '    diffuseColor.rgb = vTint; wallRough = 0.62;\n' +
        '  }\n' +
        '  diffuseColor.rgb = min(diffuseColor.rgb * 0.62, vec3(0.44));'],         // white paint is never as bright as paper, and must not glare in the sun
      ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(wallRough, 0.3, 1.0);'],
      ['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' +
        '  {\n' +                                                                  // lean the surface by its picture, working out which way the picture lies from how it changes across the screen
        '    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 st0 = dFdx(vLay), st1 = dFdy(vLay);\n' +
        '    vec3 q1perp = cross(q1, normal), q0perp = cross(normal, q0);\n' +
        '    vec3 T = q1perp * st0.x + q0perp * st1.x, B = q1perp * st0.y + q0perp * st1.y;\n' +
        '    float det = max(dot(T, T), dot(B, B)), scale = det == 0.0 ? 0.0 : inversesqrt(det);\n' +
        '    vec2 tilt = (wallLean.xy * 2.0 - 1.0) * 0.8;\n' +
        '    normal = normalize(T * (tilt.x * scale) - B * (tilt.y * scale) + normal);\n' +
        '  }']
    ]);
  const glassUniforms = { uDusk: { value: 0 } };
  const glassPaint = taught(new THREE.MeshStandardMaterial({ color: 0x0b1014, roughness: 0.06, metalness: 0, envMapIntensity: 2.2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'close-glass', glassUniforms, [
    ['#include <common>', '#include <common>\nattribute float lit; varying float vLit;'],
    ['#include <begin_vertex>', '#include <begin_vertex>\n  vLit = lit;']
  ], [
    ['#include <common>', '#include <common>\nvarying float vLit; uniform float uDusk;'],
    ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(1.0, 0.62, 0.30) * step(0.42, vLit) * (0.5 + vLit) * uDusk * 5.0;']
  ]);
  const streets = [];
  let buildingCount = 0;
  for (let from = 0; from < listed.length; from += 40) {
    const buildings = listed.slice(from, from + 40), made = shapesOf(buildings, false);
    if (turnOver()) await breathe();
    if (!made.count) continue;
    const walls = new THREE.Mesh(made.solid, wallPaint), glass = new THREE.Mesh(made.glass, glassPaint);
    walls.castShadow = true; walls.receiveShadow = true;
    [walls, glass].forEach(function (mesh) {
      mesh.position.set(world.centre.x, 0, world.centre.z);
      mesh.scale.setScalar(0.001);
      group.add(mesh);
    });
    const ball = made.solid.boundingSphere;
    streets.push({ buildings: buildings, walls: walls, glass: glass, fine: false, x: east(ball.center.x), y: ball.center.y / 1000, z: south(ball.center.z), reach: ball.radius / 1000 });
    buildingCount += made.count;
  }
  // Gives the nearest street within reach of the camera its finest parts. One street at a time, every few pictures.
  let turns = 0;
  function refine(eye) {
    if (small || !eye || ++turns % 6) return;
    let nearest = null, least = 0.45;       // kilometres
    streets.forEach(function (street) {
      if (street.fine) return;
      const far = Math.hypot(eye.x - street.x, eye.y - street.y, eye.z - street.z) - street.reach;
      if (far < least) { least = far; nearest = street; }
    });
    if (!nearest) return;
    const made = shapesOf(nearest.buildings, true);
    nearest.walls.geometry.dispose(); nearest.glass.geometry.dispose();
    nearest.walls.geometry = made.solid; nearest.glass.geometry = made.glass;
    nearest.fine = true;
  }

  await breathe();

  // 7. The trees, from map-trees.js. In the square they stand wherever the ground picture shows tree
  // cover, at about their real spacing, and cast shadows.
  const spacing = small ? 9.5 : 6.4;
  const builtCells = new Set();           // the 5 metre squares at and around each corner of a building, so no tree stands against one
  data.buildings.forEach(function (building) {
    const o = building.outline;
    for (let n = 0; n < o.length; n += 2) {
      const cx = Math.round(o[n] / 5), cz = Math.round(o[n + 1] / 5);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) builtCells.add((cx + a) * 4096 + cz + b);
    }
  });
  function footprintNear(x, z) { return builtCells.has(Math.round(x / 5) * 4096 + Math.round(z / 5)); }      // is there a building right here?
  const roadCells = new Set();            // the 4 metre squares a road passes through, so no tree stands in one
  data.roads.forEach(function (road) {
    if (road.kind === 'path') return;
    const reach = Math.ceil((road.wide / 2 + 2.5) / 4);
    for (let k = 0; k < road.points.length; k += 2) {
      const cx = Math.round(road.points[k] / 4), cz = Math.round(road.points[k + 1] / 4);
      for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) roadCells.add((cx + a) * 4096 + cz + b);
    }
  });
  // Which tree stands at a spot: mostly the full broad-leaved ones, with firs in patches of their own.
  const SHARES = [0.50, 0.30, 0.13, 0.07];
  function kindAt(x, z, pick, thick) {
    if (chance(Math.floor(x / 90), Math.floor(z / 90)) > 0.8 && pick < 0.6) return pick < 0.35 ? 4 : 5;
    let sum = 0, which = 0;
    for (let t = 0; t < 4; t++) { sum += SHARES[t]; if (pick <= sum) { which = t; break; } }
    return thick > 0.85 && which === 3 ? 0 : which;        // the old gnarled tree is for open ground, not deep woods
  }
  const stand = [];
  for (let cz = Math.ceil(-half / spacing); cz < half / spacing; cz++) {
    for (let cx = Math.ceil(-half / spacing); cx < half / spacing; cx++) {
      const x = (cx + chance(cx, cz) * 0.9) * spacing, z = (cz + chance(cz + 31, cx) * 0.9) * spacing;
      if (inFrom(x, z) < 4) continue;
      const thick = covering(x, z, 0);
      if (chance(cx * 3 + 1, cz * 7 + 2) > (thick - 0.22) * 1.6) continue;
      if (roadCells.has(Math.round(x / 4) * 4096 + Math.round(z / 4)) || footprintNear(x, z)) continue;
      const which = kindAt(x, z, chance(cx + 17, cz + 5), thick), tree = world.trees.kinds[which], luck = chance(cx + 3, cz + 11);
      const grown = (tree.grown[0] + (tree.grown[1] - tree.grown[0]) * luck) * (0.8 + 0.2 * clamp(thick * 1.4));
      stand.push(which, east(x), land(x, z), south(z), grown, chance(cz, cx + 9) * 6.283, 0.82 + chance(cx + 5, cz + 1) * 0.36, chance(cx + 8, cz + 2) - 0.5);
    }
    if (turnOver()) await breathe();
  }
  const wood = world.trees.wood(stand.length / 8, true);
  wood.begin();
  for (let n = 0; n < stand.length; n += 8) wood.add(stand[n], stand[n + 1], stand[n + 2], stand[n + 3], stand[n + 4], stand[n + 5], stand[n + 6], stand[n + 7]);
  const treeCount = wood.end();
  group.add(wood.group);

  await breathe();

  // Around the square, the wider photograph's own woods are planted too, a little more thinly and
  // without shadows, so that the square does not stand out as an island of trees.
  const around = world.around, W = 1024, wider = read(world.pictures.woods, W, W), farther = [], apart = small ? 0.022 : 0.012;
  for (let cz = Math.ceil(around[1] / apart); cz < around[3] / apart; cz++) {
    for (let cx = Math.ceil(around[0] / apart); cx < around[2] / apart; cx++) {
      const X = (cx + chance(cx, cz + 2) * 0.9) * apart, Z = (cz + chance(cz + 13, cx) * 0.9) * apart;
      const x = (X - world.centre.x) * 1000, z = (Z - world.centre.z) * 1000;
      if (inFrom(x, z) >= 4) continue;                    // the square has its own
      const px = Math.min(Math.max(Math.round((X - around[0]) / (around[2] - around[0]) * (W - 1)), 0), W - 1), pz = Math.min(Math.max(Math.round((Z - around[1]) / (around[3] - around[1]) * (W - 1)), 0), W - 1);
      const thick = wider[(pz * W + px) * 4] / 255;
      if (chance(cx * 3 + 1, cz * 7 + 2) > (thick - 0.3) * 1.5) continue;
      const which = kindAt(x, z, chance(cx + 17, cz + 5), 1), tree = world.trees.kinds[which], luck = chance(cx + 3, cz + 11);
      farther.push(which, X, world.surface(X, Z), Z, (tree.grown[0] + (tree.grown[1] - tree.grown[0]) * luck) * 1.3, chance(cz, cx + 9) * 6.283, 0.82 + chance(cx + 5, cz + 1) * 0.36, chance(cx + 8, cz + 2) - 0.5);
    }
    if (turnOver()) await breathe();
  }
  const outer = world.trees.wood(farther.length / 8, false);
  outer.begin();
  for (let n = 0; n < farther.length; n += 8) outer.add(farther[n], farther[n + 1], farther[n + 2], farther[n + 3], farther[n + 4], farther[n + 5], farther[n + 6], farther[n + 7]);
  const outerCount = outer.end();
  group.add(outer.group);

  await breathe();

  // 8. Life: cars on the main road, at their true size, a few each way, with lamps toward dusk; and a train.
  const lanes = data.roads.filter(function (road) { return road.kind === 'main' && road.points.length > 40; }).map(function (road) {
    const marks = [0];
    for (let k = 2; k < road.points.length; k += 2) marks.push(marks[marks.length - 1] + Math.hypot(road.points[k] - road.points[k - 2], road.points[k + 1] - road.points[k - 1]));
    return { road: road, marks: marks, long: marks[marks.length - 1] };
  });
  const body = new THREE.BoxGeometry(4.3, 0.75, 1.75).translate(0, 0.62, 0), cabin = new THREE.BoxGeometry(2.3, 0.6, 1.55).translate(-0.2, 1.28, 0);
  const carShape = new THREE.BufferGeometry(), carSpots = [], carNormals = [];
  [body, cabin].forEach(function (part) {
    const plain = part.toNonIndexed();
    carSpots.push.apply(carSpots, plain.attributes.position.array); carNormals.push.apply(carNormals, plain.attributes.normal.array);
  });
  carShape.setAttribute('position', new THREE.Float32BufferAttribute(carSpots, 3));
  carShape.setAttribute('normal', new THREE.Float32BufferAttribute(carNormals, 3));
  const fleet = [];
  lanes.forEach(function (lane, n) {
    for (let k = 0; k < Math.max(2, Math.round(lane.long / 260)); k++) {
      fleet.push({ lane: lane, way: 1, start: chance(n + 1, k) * lane.long, speed: 12 + chance(k, n + 5) * 5 });
      fleet.push({ lane: lane, way: -1, start: chance(n + 9, k + 3) * lane.long, speed: 12 + chance(k + 4, n) * 5 });
    }
  });
  const PAINTS = [0xb8bcc0, 0x2a2d33, 0x7a1f1c, 0x1f3a5c, 0xd9d6cf, 0x4a4f45, 0x8a8f96];
  const cars = new THREE.InstancedMesh(carShape, world.shade(new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.35 })), Math.max(fleet.length, 1));
  const under = new THREE.InstancedMesh(new THREE.PlaneGeometry(5.2, 2.5).rotateX(-Math.PI / 2).translate(0, 0.06, 0),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), Math.max(fleet.length, 1));
  const lampShape = new THREE.BufferGeometry();
  const lampSpots = [], lampTints = [];
  [[2.16, 0.68, 0.6, 1], [2.16, 0.68, -0.6, 1], [-2.16, 0.74, 0.62, 0], [-2.16, 0.74, -0.62, 0]].forEach(function (lamp) {
    const box = new THREE.BoxGeometry(0.06, 0.16, 0.34).translate(lamp[0], lamp[1], lamp[2]).toNonIndexed();
    lampSpots.push.apply(lampSpots, box.attributes.position.array);
    for (let v = 0; v < box.attributes.position.count; v++) lampTints.push(lamp[3] ? 1 : 1, lamp[3] ? 0.92 : 0.05, lamp[3] ? 0.75 : 0.03);
  });
  lampShape.setAttribute('position', new THREE.Float32BufferAttribute(lampSpots, 3));
  lampShape.setAttribute('color', new THREE.Float32BufferAttribute(lampTints, 3));
  const lampPaint = new THREE.MeshBasicMaterial({ vertexColors: true });
  const lamps = new THREE.InstancedMesh(lampShape, lampPaint, Math.max(fleet.length, 1));
  const park = new THREE.Object3D(), carTint = new THREE.Color();
  fleet.forEach(function (car, n) { cars.setColorAt(n, carTint.setHex(PAINTS[Math.floor(chance(n, 4) * PAINTS.length)])); });
  [cars, under, lamps].forEach(function (mesh) { mesh.count = fleet.length; mesh.frustumCulled = false; group.add(mesh); });
  cars.receiveShadow = true;
  under.renderOrder = 2;
  // A train on the longest railway through the square, if there is one: an engine and five coaches
  // that pass through every minute or so.
  const track = data.roads.filter(function (road) { return road.kind === 'rail'; }).map(function (road) {
    const marks = [0];
    for (let k = 2; k < road.points.length; k += 2) marks.push(marks[marks.length - 1] + Math.hypot(road.points[k] - road.points[k - 2], road.points[k + 1] - road.points[k - 1]));
    return { road: road, marks: marks, long: marks[marks.length - 1] };
  }).sort(function (a, b) { return b.long - a.long; })[0];
  const COACHES = 6, COACH = 26;
  const coaches = new THREE.InstancedMesh(new THREE.BoxGeometry(COACH - 1.2, 3.3, 3.0).translate(0, 2.35, 0), world.shade(new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0.55 })), COACHES);
  const below = new THREE.InstancedMesh(new THREE.PlaneGeometry(COACH, 3.6).rotateX(-Math.PI / 2).translate(0, 0.25, 0),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), COACHES);
  for (let n = 0; n < COACHES; n++) coaches.setColorAt(n, carTint.setHex(n ? 0xaeb4ba : 0x26476b));
  [coaches, below].forEach(function (mesh) { mesh.count = track && track.long > 500 ? COACHES : 0; mesh.frustumCulled = false; group.add(mesh); });
  coaches.receiveShadow = true;
  below.renderOrder = 2;
  function runTrain(seconds) {
    if (!coaches.count) return;
    const points = track.road.points, head = (seconds * 24) % (track.long + 1300) - 100;
    for (let n = 0; n < COACHES; n++) {
      const along = head - n * COACH;
      if (along < 0 || along > track.long) { park.scale.setScalar(0); park.updateMatrix(); coaches.setMatrixAt(n, park.matrix); below.setMatrixAt(n, park.matrix); continue; }
      let k = 0;
      while (k < track.marks.length - 2 && track.marks[k + 1] < along) k++;
      const t = (along - track.marks[k]) / ((track.marks[k + 1] - track.marks[k]) || 1);
      const dx = points[k * 2 + 2] - points[k * 2], dz = points[k * 2 + 3] - points[k * 2 + 1];
      const x = points[k * 2] + dx * t, z = points[k * 2 + 1] + dz * t, h = track.road.high[k] + (track.road.high[k + 1] - track.road.high[k]) * t;
      park.position.set(east(x), high(x, z, h) + 0.00004 - (1 - clamp(inFrom(x, z) / 30)) * 0.008, south(z));
      park.rotation.set(0, Math.atan2(-dz, dx), 0);
      park.scale.setScalar(0.001);
      park.updateMatrix();
      coaches.setMatrixAt(n, park.matrix); below.setMatrixAt(n, park.matrix);
    }
    coaches.instanceMatrix.needsUpdate = below.instanceMatrix.needsUpdate = true;
  }
  function drive(seconds) {
    runTrain(seconds);
    fleet.forEach(function (car, n) {
      const lane = car.lane, points = lane.road.points;
      let along = (car.start + seconds * car.speed * car.way) % lane.long;
      if (along < 0) along += lane.long;
      let k = 0;
      while (k < lane.marks.length - 2 && lane.marks[k + 1] < along) k++;
      const t = (along - lane.marks[k]) / ((lane.marks[k + 1] - lane.marks[k]) || 1);
      const dx = points[k * 2 + 2] - points[k * 2], dz = points[k * 2 + 3] - points[k * 2 + 1], length = Math.hypot(dx, dz) || 1;
      // Keep to the right-hand side of the road.
      const x = points[k * 2] + dx * t - dz / length * 1.75 * car.way, z = points[k * 2 + 1] + dz * t + dx / length * 1.75 * car.way;
      const h = lane.road.high[k] + (lane.road.high[k + 1] - lane.road.high[k]) * t;
      const edge = clamp(inFrom(x, z) / 30);               // sink out of sight at the rim, where the modelled road ends
      park.position.set(east(x), high(x, z, h) + 0.00004 - (1 - edge) * 0.004, south(z));
      park.rotation.set(0, Math.atan2(-dz * car.way, dx * car.way), 0);
      park.scale.setScalar(0.001);
      park.updateMatrix();
      cars.setMatrixAt(n, park.matrix); under.setMatrixAt(n, park.matrix); lamps.setMatrixAt(n, park.matrix);
    });
    cars.instanceMatrix.needsUpdate = under.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true;
  }

  // Last, the graphics card is given the square's pictures and works out how to draw its surfaces,
  // before the square is shown: done in the square's first picture instead, that would stop the map for a moment.
  await breathe();
  world.renderer.initTexture(coverMap);
  world.renderer.initTexture(tintMap);
  await breathe();
  await world.warm(group);
  // The square then comes into view a part at a time over its first few pictures: the land, then the
  // buildings, then the trees. Handing all of it to the graphics card in one picture would stop the map again.
  const hidden = [];
  group.traverse(function (part) { if (part.isMesh) { part.visible = false; hidden.push(part); } });
  function reveal() {
    for (let weight = 0; hidden.length && weight < 250000;) {
      const part = hidden.shift();
      part.visible = true;
      weight += part.geometry.attributes.position.count + 20000;
    }
    if (!hidden.length) world.shown();
  }

  return {
    group: group,
    half: half,
    trees: treeCount + outerCount,
    buildings: buildingCount,
    land: land,
    // Does this view plant its own trees at this point of the map? (The square and the photograph around it.)
    plants: function (x, z) { return x > world.around[0] && x < world.around[2] && z > world.around[1] && z < world.around[3]; },
    // Is this point of the map inside the square, at least `margin` metres in from its rim?
    holds: function (x, z, margin) { return Math.max(Math.abs(x - world.centre.x), Math.abs(z - world.centre.z)) * 1000 < half - (margin || 0); },
    // The height of the modelled land at a point of the map, in the map's own measure.
    lift: function (x, z) { return land((x - world.centre.x) * 1000, (z - world.centre.z) * 1000); },
    setDusk: function (amount) {
      glassUniforms.uDusk.value = Math.max(amount - 0.2, 0) * 1.25;
      lampPaint.color.setScalar(0.25 + amount * 2.6);       // car lamps are dull by day and shine at dusk
    },
    // Called every picture, with the time and where the camera is (in the map's own measure).
    update: function (seconds, eye) {
      if (hidden.length) reveal();
      ripples.offset.set(seconds * 0.012, seconds * 0.007); drive(seconds); refine(eye);
    },
    // Frees what this square holds on the graphics card. The trees' and surfaces' pictures are shared, and stay.
    dispose: function () {
      group.traverse(function (part) { if (part.geometry) part.geometry.dispose(); });
      [groundPaint, roadPaint, water.material, wallPaint, glassPaint, cars.material, under.material, lampPaint, coaches.material, below.material].forEach(function (paint) { paint.dispose(); });
      [coverMap, tintMap, ripples].forEach(function (picture) { picture.dispose(); });
    }
  };
}
