// The trees of the 3D map. Each tree is one flat card that turns to face the camera and shows a
// picture of a scanned tree, taken from nearest that side and height. A second picture says which
// way each point of the tree faces, so that the sun lights it properly, and the same card turned
// toward the sun casts the tree's shadow. Thousands can be drawn at little cost.
//
// The pictures are sheets of 32 views of each tree (8 compass directions at 4 heights), made once
// with tools/tree-bake.html from scans by Poly Haven (polyhaven.com, CC0).
//
// `world` gives: `pictures` (each tree's two sheets, by name), `shade(material)` (adds cloud
// shadows and the passing of time) and `small` (true on phones).

// `high` and `radius` are the scan's own size in metres; `grown` is how tall it stands on the map.
export const TREES = [
  { name: 'leafy-d', high: 4.53, radius: 3.10, grown: [15, 23] },      // a full, round crown
  { name: 'leafy-b', high: 4.53, radius: 3.28, grown: [13, 20] },      // a lighter crown
  { name: 'leafy-a', high: 4.53, radius: 2.69, grown: [10, 16] },      // a slender young tree
  { name: 'leafy-c', high: 5.01, radius: 3.23, grown: [8, 12] },       // an old, gnarled one for open ground
  { name: 'fir-a', high: 18.84, radius: 9.82, grown: [19, 27], fir: true },
  { name: 'fir-b', high: 13.97, radius: 7.33, grown: [14, 21], fir: true }
];
const ACROSS = 8, DOWN = 4;

export function makeTrees(THREE, world) {
  // Adds to one of three.js's own materials: `vertex` and `fragment` are lists of [find, put] pairs.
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
  function sheet(image, coloured) {
    const made = new THREE.Texture(image);
    if (coloured) made.colorSpace = THREE.SRGBColorSpace;
    made.flipY = false; made.anisotropy = 4;
    made.needsUpdate = true;
    return made;
  }
  // Stands the card up facing the camera (or the sun, when the shadow is being worked out), sways
  // it a little in the wind, and chooses which of the 32 pictures to show.
  const CARD =
    '  vec3 toEye = isOrthographic ? normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])) : normalize(cameraPosition - centre);\n' +
    '  toEye.y = min(toEye.y, 0.985);\n' +
    '  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toEye)), up = cross(toEye, right);\n' +
    '  float gust = sin(uSeconds * 1.3 + centre.x * 913.0 + centre.z * 711.0) * 0.012 * (position.y + 1.0);\n' +
    '  vec3 transformed = centre + (right * (position.x + gust) + up * position.y) * shape.x;\n' +
    '  float turn = atan(toEye.x, toEye.z) - shape.y;\n' +
    '  float column = mod(floor(turn / 6.2831853 * ' + ACROSS + '.0 + 0.5), ' + ACROSS + '.0);\n' +
    '  float row = clamp(floor((degrees(asin(clamp(toEye.y, -1.0, 1.0))) - 6.0) / 24.0 + 0.5), 0.0, ' + (DOWN - 1) + '.0);\n' +
    '  vec2 inFrame = clamp(vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5), 0.004, 0.996);\n' +
    '  vFrame = (vec2(column, row) + inFrame) / vec2(' + ACROSS + '.0, ' + DOWN + '.0);\n' +
    '  vSpin = shape.y; vTone = shape.zw;\n';
  const HEAD = '#include <common>\nattribute vec3 centre; attribute vec4 shape; varying vec2 vFrame; varying float vSpin; varying vec2 vTone;';
  const paints = TREES.map(function (tree) {
    const uniforms = { uTree: { value: sheet(world.pictures[tree.name + '-colour'], true) }, uFacing: { value: sheet(world.pictures[tree.name + '-facing'], false) } };
    const paint = taught(world.shade(new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, alphaTest: 0.34, alphaToCoverage: !world.small, side: THREE.DoubleSide })),
      'tree' + (tree.fir ? '-fir' : ''), uniforms, [[HEAD.split('\n')[0], HEAD], ['#include <begin_vertex>', CARD]], [
        ['#include <common>', '#include <common>\nvarying vec2 vFrame; varying float vSpin; varying vec2 vTone; uniform sampler2D uTree; uniform sampler2D uFacing;'],
        ['#include <map_fragment>',
          '  vec4 leafy = texture2D(uTree, vFrame);\n' +
          '  vec3 hue = ' + (tree.fir ? 'vec3(0.50, 0.80, 0.50)' : 'mix(vec3(0.92, 1.0, 0.72), vec3(1.12, 1.0, 0.62), vTone.y + 0.5)') + ';\n' +      // a little cooler or warmer from tree to tree
          '  vec2 fromMiddle = abs(fract(vFrame * vec2(' + ACROSS + '.0, ' + DOWN + '.0)) - 0.5) * 2.0;\n' +
          '  diffuseColor = vec4(leafy.rgb * hue * vTone.x * 1.25, leafy.a * (1.0 - smoothstep(0.86, 0.98, max(fromMiddle.x, fromMiddle.y))));'],      // fade at the picture\'s edge, so a twig that ran off it does not end in a straight line
        ['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' +
          '  {\n' +
          '    vec3 faces = texture2D(uFacing, vFrame).rgb * 2.0 - 1.0;\n' +
          '    float c = cos(vSpin), s = sin(vSpin);\n' +
          '    normal = normalize(mat3(viewMatrix) * vec3(faces.x * c + faces.z * s, faces.y, faces.z * c - faces.x * s));\n' +
          '  }']
      ]);
    // Its shadow: the same card, turned to face the sun instead.
    const shadow = taught(world.shade(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })), 'tree-shadow', uniforms,
      [[HEAD.split('\n')[0], HEAD], ['#include <begin_vertex>', CARD]], [
        ['#include <common>', '#include <common>\nvarying vec2 vFrame; uniform sampler2D uTree;'],
        ['#include <alphatest_fragment>', '  if (texture2D(uTree, vFrame).a < 0.4) discard;']
      ]);
    return { paint: paint, shadow: shadow, sheets: [uniforms.uTree.value, uniforms.uFacing.value] };
  });
  const CORNERS = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], UPWARD = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];

  return {
    kinds: TREES,
    // Every tree's two pictures, so that map.js can hand them to the graphics card one at a time.
    sheets: paints.reduce(function (all, paint) { return all.concat(paint.sheets); }, []),
    // A wood: room for up to `most` trees of each kind, planted (and planted afresh) with begin, add and end.
    // `shadows` says whether its trees cast shadows.
    wood: function (most, shadows) {
      const group = new THREE.Group();
      const kinds = TREES.map(function (tree, which) {
        const shape = new THREE.InstancedBufferGeometry();
        shape.setAttribute('position', new THREE.Float32BufferAttribute(CORNERS, 3));
        shape.setAttribute('normal', new THREE.Float32BufferAttribute(UPWARD, 3));
        const centre = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3), form = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
        shape.setAttribute('centre', centre);
        shape.setAttribute('shape', form);
        shape.instanceCount = 0;
        const mesh = new THREE.Mesh(shape, paints[which].paint);
        mesh.customDepthMaterial = paints[which].shadow;
        mesh.castShadow = !!shadows; mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        group.add(mesh);
        return { shape: shape, centre: centre, form: form, count: 0 };
      });
      return {
        group: group,
        begin: function () { kinds.forEach(function (kind) { kind.count = 0; }); },
        // One tree: which kind; where its foot is (the map's kilometres); how tall, in metres; which
        // way it is turned; how bright it is (about 1); and how warm its green is (-0.5 to 0.5).
        add: function (which, x, ground, z, grown, turn, tone, warmth) {
          const kind = kinds[which], tree = TREES[which], n = kind.count;
          if (n >= most) return;
          const scale = grown / tree.high / 1000;
          kind.centre.array[n * 3] = x; kind.centre.array[n * 3 + 1] = ground + tree.high / 2 * scale; kind.centre.array[n * 3 + 2] = z;
          kind.form.array[n * 4] = tree.radius * scale; kind.form.array[n * 4 + 1] = turn; kind.form.array[n * 4 + 2] = tone; kind.form.array[n * 4 + 3] = warmth;
          kind.count = n + 1;
        },
        end: function () {
          let total = 0;
          kinds.forEach(function (kind) {
            kind.shape.instanceCount = kind.count;
            kind.centre.needsUpdate = true; kind.form.needsUpdate = true;
            total += kind.count;
          });
          return total;
        }
      };
    }
  };
}
