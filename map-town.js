// The buildings of the map's core, raised as simple blocks with roofs, and lit from inside at dusk.
// map.js fetches this file, and the list of buildings in map-buildings.js, the first time the camera
// comes close to the land. Only the buildings near where the camera is looking are drawn.
//
// `world` gives: lift(x, z) for the height of the ground in kilometres, `taller` (how much heights are
// exaggerated), `small` (true on phones), `shade(material)` to add cloud shadows, `buildings`, the
// flat list of six numbers for each building (see tools/make-map.py), and `skip(x, z)`, which says
// whether a point is inside a close view that models its own buildings.

export function makeTown(THREE, world) {
  const list = world.buildings, count = Math.floor(list.length / 6);
  const REACH = world.small ? 4.5 : 7, MOST = world.small ? 2500 : 9000;
  const RISE = world.taller * 1.25 / 1000;          // metres of height to kilometres on the map, a little taller than life so they read

  // Sort the buildings into one-kilometre squares once, so the ones near a point are quick to find.
  const squares = new Map();
  for (let n = 0; n < count; n++) {
    const key = Math.floor(list[n * 6] / 1000) * 4096 + Math.floor(list[n * 6 + 1] / 1000);
    if (!squares.has(key)) squares.set(key, []);
    squares.get(key).push(n);
  }

  // Three shapes, each drawn once for every building: the walls, a pitched roof, and a band of lit windows.
  const block = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const pitched = new THREE.BufferGeometry();
  pitched.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0,         // the south slope
    0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0, 0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0,      // the north slope
    -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0, 0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, 0      // the two gable ends
  ], 3));
  pitched.computeVertexNormals();
  function paint(colour) { return world.shade(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9, metalness: 0 })); }
  const walls = new THREE.InstancedMesh(block, paint(0xffffff), MOST);
  const roofs = new THREE.InstancedMesh(pitched, paint(0xffffff), MOST);
  roofs.material.side = THREE.DoubleSide;         // so a roof shows whichever way its faces were wound
  const glow = new THREE.MeshStandardMaterial({ color: 0x1a1408, emissive: 0xffb45e, emissiveIntensity: 0, roughness: 1 });
  const windows = new THREE.InstancedMesh(block, glow, MOST);
  const group = new THREE.Group();
  [walls, roofs, windows].forEach(function (mesh) {
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = mesh !== windows;
    group.add(mesh);
  });
  windows.visible = false;

  const WALLS = [0xf1ead8, 0xe9e2cf, 0xd9d2c0, 0xc9c1ae, 0xa5553f, 0x8f4a3a, 0xd8c9a0, 0xbfb8a8, 0xfaf7ef];
  const ROOFS = [0x4a4a4c, 0x5a5550, 0x3d3a38, 0x6b4a3a, 0x7a3f33, 0x55585a];
  function chance(n, salt) { const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453; return s - Math.floor(s); }
  const setting = new THREE.Object3D(), tint = new THREE.Color();
  let builtAt = null;

  // Fills the three shapes with the buildings within REACH of a point.
  function raise(nearX, nearZ) {
    let made = 0, roofed = 0, lit = 0;
    for (let sx = Math.floor(nearX - REACH); sx <= nearX + REACH; sx++) {
      for (let sz = Math.floor(nearZ - REACH); sz <= nearZ + REACH; sz++) {
        const here = squares.get(sx * 4096 + sz);
        if (!here) continue;
        for (let k = 0; k < here.length && made < MOST; k++) {
          const n = here[k], x = list[n * 6] / 1000, z = list[n * 6 + 1] / 1000;
          if (Math.hypot(x - nearX, z - nearZ) > REACH || (world.skip && world.skip(x, z))) continue;
          const long = list[n * 6 + 2] / 1000, deep = list[n * 6 + 3] / 1000, tall = list[n * 6 + 5] * RISE;
          const ground = world.lift(x, z) + 0.008;
          setting.rotation.set(0, -list[n * 6 + 4] * Math.PI / 180, 0);       // the long side runs along the building's own x
          setting.position.set(x, ground, z);
          setting.scale.set(long, tall, deep);
          setting.updateMatrix();
          walls.setMatrixAt(made, setting.matrix);
          // Big buildings are plain and pale; houses take one of the wall colours.
          const big = list[n * 6 + 2] * list[n * 6 + 3] > 1500;
          walls.setColorAt(made, tint.setHex(big ? WALLS[3 + Math.floor(chance(n, 1) * 5) % 2 * 4] : WALLS[Math.floor(chance(n, 1) * WALLS.length)]));
          made++;
          if (Math.min(long, deep) < 0.024 && roofed < MOST) {                // a pitched roof for anything house-sized
            setting.position.y = ground + tall;
            setting.scale.set(long * 1.06, Math.min(long, deep) * 0.42 * world.taller, deep * 1.06);
            setting.updateMatrix();
            roofs.setMatrixAt(roofed, setting.matrix);
            roofs.setColorAt(roofed, tint.setHex(ROOFS[Math.floor(chance(n, 2) * ROOFS.length)]));
            roofed++;
          }
          if (chance(n, 3) < 0.62 && lit < MOST) {                            // most, not all, have their lights on at dusk
            setting.position.y = ground + tall * 0.3;
            setting.scale.set(long * 1.03, tall * 0.34, deep * 1.03);
            setting.updateMatrix();
            windows.setMatrixAt(lit, setting.matrix);
            lit++;
          }
        }
      }
    }
    walls.count = made; roofs.count = roofed; windows.count = lit;
    [walls, roofs, windows].forEach(function (mesh) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; });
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
    // Called when what `world.skip` leaves out has changed, so the buildings are raised afresh.
    again: function () { builtAt = null; },
    // 0 is full day, 1 is dusk: the windows light up between.
    setDusk: function (amount) {
      glow.emissiveIntensity = Math.max(amount - 0.15, 0) * 4.5;
      windows.visible = amount > 0.15;
    }
  };
}
