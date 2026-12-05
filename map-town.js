// The buildings between the places on the map. Each is a simple house or block at its true size,
// painted in the colours of the modelled buildings of the close views (map-houses.js), with windows
// drawn onto its walls that light up at dusk. They are only ever seen from some way off, so they
// are kept light: one shape for walls and one for roofs, each drawn once for every building.
// map.js fetches this file, and the list of buildings in map-buildings.js, the first time the camera
// comes close to the land. Only the buildings near where the camera is looking are drawn.
//
// `world` gives: top(x, z) for the height, in kilometres, of the photograph on show at a point;
// `small` (true on phones); `shade(material)` to add cloud shadows; `buildings`, the flat list of six
// numbers for each building (see tools/make-map.py); and `skip(x, z)`, which says whether a point is
// inside a close view that models its own buildings.

// Paint and roof colours, the same as map-houses.js uses.
const PAINTS = [0xf4f1e8, 0xf4f1e8, 0xf1eee4, 0xf1eee4, 0xece8dc, 0xefe6c8, 0xe9ddb9, 0xe8d795, 0x9fb0bd, 0x8598a8, 0xa9b59a, 0x93a385, 0x8e3b2e, 0xc9c8c2, 0x5d6063, 0x4b5057];
const BIG = [0xe8dfc4, 0xb9bbb8, 0xc4c7c9, 0xcbbfa6, 0xb5b8ba, 0x8a4a3a, 0x7c4636];      // big buildings: painted walls, metal siding, brick
const ROOFS = [0x55585c, 0x45474a, 0x6a6c6e, 0x4e5154, 0x5c4a3c, 0x6b5747, 0x5a6358];

export function makeTown(THREE, world) {
  const list = world.buildings, count = Math.floor(list.length / 6);
  const REACH = world.small ? 4.5 : 7, MOST = world.small ? 2500 : 9000;

  // Sort the buildings into one-kilometre squares once, so the ones near a point are quick to find.
  const squares = new Map();
  for (let n = 0; n < count; n++) {
    const key = Math.floor(list[n * 6] / 1000) * 4096 + Math.floor(list[n * 6 + 1] / 1000);
    if (!squares.has(key)) squares.set(key, []);
    squares.get(key).push(n);
  }

  // The walls are a box that also reaches well below the ground, so that a house on a slope, or on
  // land a little lower than expected, never shows a gap beneath it. The roof is a pitched one.
  const block = new THREE.BoxGeometry(1, 5, 1).translate(0, -1.5, 0);
  const pitched = new THREE.BufferGeometry();
  pitched.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0,         // the south slope
    0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0, 0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0,      // the north slope
    -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0, 0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, 0      // the two gable ends
  ], 3));
  pitched.computeVertexNormals();
  // The walls' paint: the building's own colour, a dark flat roof on top, and rows of windows worked
  // out from how long and tall each wall is. Far off, the windows blur into the wall.
  const dusk = { value: 0 };
  const wallPaint = world.shade(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 }));
  const clouds = wallPaint.onBeforeCompile;
  wallPaint.onBeforeCompile = function (program) {
    clouds(program);
    program.uniforms.uDusk = dusk;
    program.vertexShader = 'varying vec4 vWall; varying vec2 vHouse;\n' + program.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
      '  vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)) * 1000.0;\n' +      // the building, in metres
      '  bool endWall = abs(normal.x) > 0.5;\n' +
      '  vWall = vec4(endWall ? position.z * size.z : position.x * size.x, position.y * size.y, endWall ? size.z : size.x, size.y);\n' +      // along the wall from its middle, up from the ground, the wall\'s length and height
      '  vHouse = vec2(fract(instanceMatrix[3].x * 37.7 + instanceMatrix[3].z * 91.3), normal.y);');
    program.fragmentShader = 'varying vec4 vWall; varying vec2 vHouse; uniform float uDusk;\nfloat townGlass;\n' + program.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' +
        '  townGlass = 0.0;\n' +
        '  if (vHouse.y > 0.5) diffuseColor.rgb = vec3(0.085, 0.085, 0.09);\n' +       // a flat roof
        '  else if (vHouse.y > -0.5 && vWall.y > 0.0) {\n' +
        '    float floors = max(floor(vWall.w / 2.75), 1.0), up = vWall.y / 2.75;\n' +
        '    float pane = step(up, floors) * step(0.34, fract(up)) * step(fract(up), 0.78) * step(abs(fract(vWall.x / 2.5) - 0.5), 0.19) * step(abs(vWall.x), vWall.z * 0.5 - 0.7);\n' +
        '    float near = 1.0 - smoothstep(0.5, 1.4, length(vViewPosition));\n' +
        '    townGlass = mix(0.07, pane, near);\n' +
        '    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.016, 0.02), townGlass);\n' +
        '  }')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
        '  totalEmissiveRadiance += vec3(1.0, 0.62, 0.30) * townGlass * step(vHouse.x, 0.62) * uDusk * 1.8;');      // most, not all, have their lights on at dusk
  };
  wallPaint.customProgramCacheKey = function () { return 'town-walls'; };
  const roofPaint = world.shade(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, side: THREE.DoubleSide }));      // two-sided, so a roof shows whichever way its faces were wound
  const walls = new THREE.InstancedMesh(block, wallPaint, MOST);
  const roofs = new THREE.InstancedMesh(pitched, roofPaint, MOST);
  const group = new THREE.Group();
  [walls, roofs].forEach(function (mesh) {
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  });

  function chance(n, salt) { const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453; return s - Math.floor(s); }
  const setting = new THREE.Object3D(), tint = new THREE.Color();
  // A painter's colour, as dark as the modelled buildings paint it: white paint is never as bright as paper.
  function paint(hex) {
    tint.setHex(hex).multiplyScalar(0.62);
    tint.r = Math.min(tint.r, 0.44); tint.g = Math.min(tint.g, 0.44); tint.b = Math.min(tint.b, 0.44);
    return tint;
  }
  let builtAt = null;

  // Fills the two shapes with the buildings within REACH of a point.
  function raise(nearX, nearZ) {
    let made = 0, roofed = 0;
    for (let sx = Math.floor(nearX - REACH); sx <= nearX + REACH; sx++) {
      for (let sz = Math.floor(nearZ - REACH); sz <= nearZ + REACH; sz++) {
        const here = squares.get(sx * 4096 + sz);
        if (!here) continue;
        for (let k = 0; k < here.length && made < MOST; k++) {
          const n = here[k], x = list[n * 6] / 1000, z = list[n * 6 + 1] / 1000;
          if (Math.hypot(x - nearX, z - nearZ) > REACH || (world.skip && world.skip(x, z))) continue;
          const long = list[n * 6 + 2] / 1000, deep = list[n * 6 + 3] / 1000, short = Math.min(long, deep);
          const house = short < 0.024, tall = Math.max(list[n * 6 + 5], 3) / 1000 * (house ? 0.8 : 1);      // a house's walls stop at its eaves
          const ground = world.top(x, z);
          setting.rotation.set(0, -list[n * 6 + 4] * Math.PI / 180, 0);       // the long side runs along the building's own x
          setting.position.set(x, ground, z);
          setting.scale.set(long, tall, deep);
          setting.updateMatrix();
          walls.setMatrixAt(made, setting.matrix);
          walls.setColorAt(made, paint(house ? PAINTS[Math.floor(chance(n, 1) * PAINTS.length)] : BIG[Math.floor(chance(n, 1) * BIG.length)]));
          made++;
          if (house) {                                                        // a pitched roof, with eaves, for anything house-sized
            setting.position.y = ground + tall - 0.0002;
            setting.scale.set(long + 0.0008, short * 0.36, deep + 0.0008);
            setting.updateMatrix();
            roofs.setMatrixAt(roofed, setting.matrix);
            roofs.setColorAt(roofed, paint(ROOFS[Math.floor(chance(n, 2) * ROOFS.length)]));
            roofed++;
          }
        }
      }
    }
    walls.count = made; roofs.count = roofed;
    [walls, roofs].forEach(function (mesh) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; });
    builtAt = [nearX, nearZ];
  }

  return {
    group: group,
    count: count,
    // Called every picture with where the camera is looking and how far away it is.
    update: function (focus) {
      group.visible = focus.far < 16;
      if (group.visible && (!builtAt || Math.hypot(focus.x - builtAt[0], focus.z - builtAt[1]) > 1)) raise(focus.x, focus.z);
    },
    // Called when the land the buildings stand on has changed (a sharper photograph was laid, or a
    // close view took over a square), so the buildings are raised afresh.
    again: function () { builtAt = null; },
    // 0 is full day, 1 is dusk: the windows light up between.
    setDusk: function (amount) { dusk.value = Math.max(amount - 0.15, 0) * 1.2; }
  };
}
