// The air above the map: the sky, the sun and its changing light through the day, haze, clouds and
// the shadows they drop on the land, and the film-style finish laid over every picture (soft focus
// in the distance, glow on bright things, colour and grain). map.js builds the land and calls this.
import * as THREE from './vendor/three/three.module.js';
import { Sky } from './vendor/three/Sky.js';
import { EffectComposer } from './vendor/three/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/three/postprocessing/RenderPass.js';
import { ShaderPass } from './vendor/three/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from './vendor/three/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/three/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from './vendor/three/postprocessing/Pass.js';

// The light at three moments. The time of day is a number from 0 (mid afternoon) through 0.5
// (golden hour) to 1 (dusk), and everything below is blended between its neighbours.
const MOMENTS = [
  { sunHigh: 34, sunBearing: 228, sun: [1.00, 0.96, 0.90], sunStrength: 5.0, skyStrength: 0.50, skyLight: [0.75, 0.84, 1.00],
    exposure: 0.38, haze: [0.56, 0.65, 0.76], turbidity: 3, rayleigh: 1.2, mie: 0.004, dusk: 0, glow: 0.12 },
  { sunHigh: 11, sunBearing: 258, sun: [1.00, 0.80, 0.58], sunStrength: 4.3, skyStrength: 0.55, skyLight: [0.75, 0.80, 0.95],
    exposure: 0.50, haze: [0.72, 0.64, 0.56], turbidity: 4, rayleigh: 2.2, mie: 0.006, dusk: 0.12, glow: 0.26 },
  { sunHigh: 1.5, sunBearing: 272, sun: [1.00, 0.50, 0.28], sunStrength: 2.4, skyStrength: 2.4, skyLight: [0.50, 0.52, 0.85],
    exposure: 0.90, haze: [0.42, 0.36, 0.44], turbidity: 6, rayleigh: 3.2, mie: 0.008, dusk: 1, glow: 0.34 }
];
const CLOUD_HIGH = 4.2;     // kilometres up (the land's heights are exaggerated, so this sits well clear of the hills)
const CLOUD_EVERY = 56;     // the pattern of clouds repeats every this many kilometres

function blend(a, b, t) { return typeof a === 'number' ? a + (b - a) * t : a.map(function (v, i) { return v + (b[i] - v) * t; }); }
function momentAt(time) {
  const at = Math.min(Math.max(time, 0), 1) * (MOMENTS.length - 1), low = Math.min(Math.floor(at), MOMENTS.length - 2);
  const made = {};
  Object.keys(MOMENTS[0]).forEach(function (key) { made[key] = blend(MOMENTS[low][key], MOMENTS[low + 1][key], at - low); });
  return made;
}

// A small picture made here, for use as a texture.
function drawn(size, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const brush = canvas.getContext('2d'), image = brush.createImageData(size, size);
  paint(image.data);
  brush.putImageData(image, 0, 0);
  const made = new THREE.CanvasTexture(canvas);
  made.wrapS = made.wrapT = THREE.RepeatWrapping;
  made.flipY = false;          // so the picture's first row is the texture's first row
  return made;
}
// Smooth random bumps that repeat without a seam: the base of the cloud pattern.
function bumps(size, cells, seed) {
  const grid = new Float32Array(cells * cells), out = new Float32Array(size * size);
  for (let n = 0; n < grid.length; n++) { const s = Math.sin((n + 1) * 127.1 + seed * 311.7) * 43758.5453; grid[n] = s - Math.floor(s); }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = x / size * cells, fy = y / size * cells, x0 = Math.floor(fx), y0 = Math.floor(fy);
      const a = fx - x0, b = fy - y0, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b);
      const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
      out[y * size + x] = (grid[y0 * cells + x0] * (1 - sa) + grid[y0 * cells + x1] * sa) * (1 - sb) + (grid[y1 * cells + x0] * (1 - sa) + grid[y1 * cells + x1] * sa) * sb;
    }
  }
  return out;
}

// Soft focus: sharp where the camera is looking, a little soft nearer and farther. It reads the
// distance of every point from the picture's own depth record, so it costs no second drawing.
class FocusPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.material = new THREE.ShaderMaterial({
      uniforms: { tColour: { value: null }, tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 9000 },
        uFocus: { value: 10 }, uMost: { value: 0 }, uShape: { value: new THREE.Vector2(1, 1) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader:
        'uniform sampler2D tColour; uniform sampler2D tDepth; uniform float uNear; uniform float uFar; uniform float uFocus; uniform float uMost; uniform vec2 uShape; varying vec2 vUv;\n' +
        'float farOf(vec2 at) { float d = texture2D(tDepth, at).x; return uNear * uFar / (uFar - d * (uFar - uNear)); }\n' +
        'void main() {\n' +
        '  float away = farOf(vUv);\n' +
        '  float soft = clamp((abs(away - uFocus) - uFocus * 0.45) / (uFocus * 1.8), 0.0, 1.0) * uMost;\n' +
        '  vec3 sum = texture2D(tColour, vUv).rgb; float count = 1.0;\n' +
        '  for (int n = 0; n < 16; n++) {\n' +                        // sixteen samples in a spiral around the point
        '    float turn = float(n) * 2.39996, reach = sqrt((float(n) + 0.5) / 16.0);\n' +
        '    sum += texture2D(tColour, vUv + vec2(cos(turn), sin(turn)) * reach * soft * uShape).rgb; count += 1.0;\n' +
        '  }\n' +
        '  gl_FragColor = vec4(min(sum / count, vec3(3.5)), 1.0);\n' +       // and cap the very brightest glints, so their glow stays small
        '}'
    });
    this.quad = new FullScreenQuad(this.material);
  }
  render(renderer, writeBuffer, readBuffer) {
    this.material.uniforms.tColour.value = readBuffer.texture;
    this.material.uniforms.tDepth.value = readBuffer.depthTexture;
    this.material.uniforms.uNear.value = this.camera.near;
    this.material.uniforms.uFar.value = this.camera.far;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

// The last touches on the picture: a little more colour and contrast, darker corners, a fine grain.
const FINISH = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uWarm: { value: 0.5 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader:
    'uniform sampler2D tDiffuse; uniform float uTime; uniform float uWarm; varying vec2 vUv;\n' +
    'void main() {\n' +
    '  vec3 c = texture2D(tDiffuse, vUv).rgb;\n' +
    '  float light = dot(c, vec3(0.2126, 0.7152, 0.0722));\n' +
    '  c = mix(vec3(light), c, 1.14);\n' +                                              // richer colour
    '  c = max((c - 0.18) * 1.07 + 0.18, 0.0);\n' +                                     // a touch more contrast
    '  c *= mix(vec3(0.94, 0.98, 1.06), vec3(1.05, 1.0, 0.93), smoothstep(0.0, 0.6, light) * uWarm + (1.0 - uWarm) * 0.5);\n' +   // cool shadows, warm lights
    '  c *= mix(0.70, 1.0, smoothstep(0.92, 0.30, distance(vUv, vec2(0.5))));\n' +      // darker corners
    '  float speck = fract(sin(dot(vUv * 913.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453);\n' +
    '  gl_FragColor = vec4(c + (speck - 0.5) * 0.010 * (0.3 + light), 1.0);\n' +        // fine grain
    '}'
};

export function makeAir(renderer, scene, camera, options) {
  const small = options.small;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;       // shadows are only worked out again when the sun has moved

  // The sky and the lights.
  const sky = new Sky();
  sky.scale.setScalar(6000);
  sky.material.uniforms.mieDirectionalG.value = 0.82;
  const skyOnly = new THREE.Scene(), mirrors = new THREE.PMREMGenerator(renderer);
  const haze = new THREE.Color();
  scene.fog = new THREE.FogExp2(haze, 0.004);
  const skyLight = new THREE.HemisphereLight(0xffffff, 0x6b5a40, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 2048 : 4096, small ? 2048 : 4096);
  sun.shadow.camera.left = -options.wide * 0.66; sun.shadow.camera.right = options.wide * 0.66;
  sun.shadow.camera.top = options.deep * 0.66; sun.shadow.camera.bottom = -options.deep * 0.66;
  sun.shadow.camera.near = 30; sun.shadow.camera.far = 340;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.12;
  scene.add(sky, skyLight, sun, sun.target);
  // The shadows usually cover the whole map. For a close view they are gathered on the land in
  // view instead, which makes them fine enough for houses and single trees.
  const sunWayOut = new THREE.Vector3(0, 1, 0);       // from the land toward the sun
  let spot = null;                                    // where the shadows are gathered: null for the whole map
  function aim() {
    const view = sun.shadow.camera;
    if (spot) {
      sun.target.position.set(spot.x, spot.y, spot.z);
      view.left = view.bottom = -spot.span; view.right = view.top = spot.span;
      view.near = 170 - spot.span * 2 - 4; view.far = 170 + spot.span * 2 + 4;
      sun.shadow.bias = -0.00006; sun.shadow.normalBias = spot.span * 2 / sun.shadow.mapSize.x * 1.6;
    } else {
      sun.target.position.set(0, 0, 0);
      view.left = -options.wide * 0.66; view.right = options.wide * 0.66;
      view.top = options.deep * 0.66; view.bottom = -options.deep * 0.66;
      view.near = 30; view.far = 340;
      sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.12;
    }
    sun.position.copy(sunWayOut).multiplyScalar(170).add(sun.target.position);
    sun.target.updateMatrixWorld();
    view.updateProjectionMatrix();
  }

  // Clouds. One repeating pattern decides both where clouds float and where their shadows fall.
  const SIZE = 256, big = bumps(SIZE, 5, 1), mid = bumps(SIZE, 11, 2), fine = bumps(SIZE, 23, 3);
  const cover = new Float32Array(SIZE * SIZE);
  for (let n = 0; n < cover.length; n++) {
    const mixed = big[n] * 0.55 + mid[n] * 0.30 + fine[n] * 0.15;
    cover[n] = Math.min(Math.max((mixed - 0.60) / 0.14, 0), 1);          // clear sky over most of the land, cloud over the rest
  }
  const shadowMap = drawn(SIZE, function (out) {
    for (let n = 0; n < cover.length; n++) { out[n * 4] = out[n * 4 + 1] = out[n * 4 + 2] = cover[n] * 255; out[n * 4 + 3] = 255; }
  });
  const shared = { uCloudMap: { value: shadowMap }, uCloud: { value: new THREE.Vector3(0, 0, 0.42) }, uSeconds: { value: 0 } };
  // Teaches one of three.js's own materials about cloud shadows, and (for trees) about wind.
  function shade(material, sways) {
    material.onBeforeCompile = function (program) {
      program.uniforms.uCloudMap = shared.uCloudMap; program.uniforms.uCloud = shared.uCloud; program.uniforms.uSeconds = shared.uSeconds;
      program.vertexShader = 'varying vec3 vCloudAt; uniform float uSeconds;\n' + program.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (sways
          ? '#ifdef USE_INSTANCING\n  float gust = sin(uSeconds * 1.6 + instanceMatrix[3].x * 37.0 + instanceMatrix[3].z * 29.0);\n  transformed.xz += vec2(gust, gust * 0.6) * 0.16 * (position.y + 1.0);\n#endif\n' : ''))
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vec4 cloudAt = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n  cloudAt = instanceMatrix * cloudAt;\n#endif\n  vCloudAt = (modelMatrix * cloudAt).xyz;');
      program.fragmentShader = 'varying vec3 vCloudAt; uniform sampler2D uCloudMap; uniform vec3 uCloud;\n' + program.fragmentShader
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.rgb *= 1.0 - texture2D(uCloudMap, vCloudAt.xz / ' + CLOUD_EVERY.toFixed(1) + ' + uCloud.xy).r * uCloud.z;');
    };
    material.customProgramCacheKey = function () { return 'clouds' + (sways ? '-sway' : ''); };
    return material;
  }
  // The clouds themselves: soft round puffs that always face the camera, gathered where the pattern is thick.
  const puffTexture = drawn(64, function (out) {
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const far = Math.hypot(x - 31.5, y - 31.5) / 32, soft = Math.max(1 - far, 0);
        out[(y * 64 + x) * 4] = out[(y * 64 + x) * 4 + 1] = out[(y * 64 + x) * 4 + 2] = 255;
        out[(y * 64 + x) * 4 + 3] = soft * soft * (3 - 2 * soft) * 255;
      }
    }
  });
  const centres = [], sizes = [], HALF = CLOUD_EVERY * 1.5, STEP = small ? 4 : 2.8;
  function chance(a, b) { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); }
  for (let z = -HALF; z < HALF; z += STEP) {
    for (let x = -HALF; x < HALF; x += STEP) {
      const u = ((x / CLOUD_EVERY % 1) + 1) % 1, v = ((z / CLOUD_EVERY % 1) + 1) % 1;
      const thick = cover[Math.floor(v * SIZE) * SIZE + Math.floor(u * SIZE)];
      if (thick < 0.3) continue;
      for (let puff = 0; puff < 1 + thick * 3; puff++) {
        const r1 = chance(x + puff, z), r2 = chance(z + puff * 3, x), r3 = chance(x * 2 + puff, z * 3);
        centres.push(x + (r1 - 0.5) * STEP * 1.6, CLOUD_HIGH + r3 * 0.9 * thick, z + (r2 - 0.5) * STEP * 1.6);
        sizes.push(0.9 + r3 * 1.2 + thick * 0.6);
      }
    }
  }
  const puffShape = new THREE.InstancedBufferGeometry();
  puffShape.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  puffShape.setAttribute('centre', new THREE.InstancedBufferAttribute(new Float32Array(centres), 3));
  puffShape.setAttribute('size', new THREE.InstancedBufferAttribute(new Float32Array(sizes), 1));
  const puffPaint = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uPuff: { value: puffTexture }, uDrift: { value: new THREE.Vector2() }, uSunSeen: { value: new THREE.Vector3() },
      uLit: { value: new THREE.Color() }, uShaded: { value: new THREE.Color() }, uHaze: { value: haze }, uThick: { value: 0.004 }, uShow: { value: 1 } },
    vertexShader:
      'attribute vec3 centre; attribute float size; uniform vec2 uDrift; varying vec2 vAt; varying float vShow; varying float vFar;\n' +
      'void main() {\n' +
      '  vec3 c = centre;\n' +
      '  c.xz = mod(c.xz + uDrift + ' + HALF.toFixed(1) + ', ' + (HALF * 2).toFixed(1) + ') - ' + HALF.toFixed(1) + ';\n' +      // drifting, and wrapping round at the edge
      '  vec4 seen = viewMatrix * vec4(c, 1.0);\n' +
      '  vFar = -seen.z;\n' +
      '  vShow = smoothstep(1.5, 7.0, vFar) * (1.0 - smoothstep(0.82, 1.0, max(abs(c.x), abs(c.z)) / ' + HALF.toFixed(1) + '));\n' +   // fade when very near, and at the field\'s edge
      '  seen.xy += position.xy * size;\n' +
      '  vAt = position.xy;\n' +
      '  gl_Position = projectionMatrix * seen;\n' +
      '}',
    fragmentShader:
      'uniform sampler2D uPuff; uniform vec3 uSunSeen; uniform vec3 uLit; uniform vec3 uShaded; uniform vec3 uHaze; uniform float uThick; uniform float uShow; varying vec2 vAt; varying float vShow; varying float vFar;\n' +
      'void main() {\n' +
      '  float soft = texture2D(uPuff, vAt * 0.5 + 0.5).a;\n' +
      '  if (soft * vShow < 0.01) discard;\n' +
      '  vec3 ball = normalize(vec3(vAt, sqrt(max(1.0 - dot(vAt, vAt), 0.0)) + 0.35));\n' +       // treat the puff as a ball, to light one side
      '  vec3 paint = mix(uShaded, uLit, smoothstep(-0.35, 0.85, dot(ball, uSunSeen)));\n' +
      '  float haze = 1.0 - exp(-uThick * uThick * vFar * vFar * 0.5);\n' +
      '  gl_FragColor = vec4(mix(paint, uHaze, haze), soft * vShow * 0.82 * uShow);\n' +
      '  #include <tonemapping_fragment>\n' +
      '  #include <colorspace_fragment>\n' +
      '}'
  });
  const clouds = new THREE.Mesh(puffShape, puffPaint);
  clouds.frustumCulled = false;
  clouds.renderOrder = 5;
  scene.add(clouds);

  // The film-style finish. Phones skip the costly parts.
  const record = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: small ? 0 : 4, depthTexture: new THREE.DepthTexture(4, 4) });
  const film = new EffectComposer(renderer, record);
  film.addPass(new RenderPass(scene, camera));
  const focus = small ? null : new FocusPass(camera);
  const glow = small ? null : new UnrealBloomPass(new THREE.Vector2(4, 4), 0.25, 0.55, 1.5);
  const finish = new ShaderPass(FINISH);
  if (focus) film.addPass(focus);
  if (glow) film.addPass(glow);
  film.addPass(finish);
  film.addPass(new OutputPass());

  // Sets everything for a time of day.
  const sunAt = new THREE.Vector3(), seenSun = new THREE.Vector3();
  let time = -1, mirroredAt = -1, shadowedAt = -1, now = MOMENTS[1];
  function setTime(to) {
    if (to === time) return;
    time = to;
    now = momentAt(time);
    const high = now.sunHigh * Math.PI / 180, bearing = now.sunBearing * Math.PI / 180;
    sunAt.set(Math.sin(bearing) * Math.cos(high), Math.sin(high), -Math.cos(bearing) * Math.cos(high));
    sky.material.uniforms.sunPosition.value.copy(sunAt);
    sky.material.uniforms.turbidity.value = now.turbidity;
    sky.material.uniforms.rayleigh.value = now.rayleigh;
    sky.material.uniforms.mieCoefficient.value = now.mie;
    // The light never comes from below the land, even after the sun has set.
    const lightHigh = Math.max(high, 0.07);
    sunWayOut.set(Math.sin(bearing) * Math.cos(lightHigh), Math.sin(lightHigh), -Math.cos(bearing) * Math.cos(lightHigh));
    aim();
    sun.color.setRGB(now.sun[0], now.sun[1], now.sun[2]);
    sun.intensity = now.sunStrength;
    skyLight.color.setRGB(now.skyLight[0], now.skyLight[1], now.skyLight[2]);
    skyLight.intensity = now.skyStrength;
    haze.setRGB(now.haze[0], now.haze[1], now.haze[2]);
    renderer.toneMappingExposure = now.exposure;
    if (glow) glow.strength = now.glow;
    finish.uniforms.uWarm.value = Math.min(1, 0.35 + time * 0.9);
    puffPaint.uniforms.uLit.value.setRGB(now.sun[0], now.sun[1], now.sun[2]).multiplyScalar(0.55 + now.sunStrength * 0.13);
    puffPaint.uniforms.uShaded.value.setRGB(now.haze[0] * 0.9 + 0.12, now.haze[1] * 0.9 + 0.12, now.haze[2] * 0.9 + 0.14);
    // What the water mirrors, and the shadows, are costly, so they follow only when the light has moved enough.
    if (Math.abs(time - mirroredAt) > 0.05) {
      mirroredAt = time;
      if (scene.environment) scene.environment.dispose();
      skyOnly.add(sky);
      scene.environment = mirrors.fromScene(skyOnly).texture;
      scene.add(sky);
    }
    if (Math.abs(time - shadowedAt) > 0.012) {
      shadowedAt = time;
      renderer.shadowMap.needsUpdate = true;
    }
  }
  setTime(options.time);

  return {
    haze: haze,
    shade: shade,
    setTime: setTime,
    // How far toward dusk it is, from 0 to 1: lamps and headlights follow this.
    dusk: function () { return now.dusk; },
    redoShadows: function () { renderer.shadowMap.needsUpdate = true; },
    // Gets the graphics card ready to draw something that is about to join the scene, without stopping
    // the map while it does. The promise is kept when it is ready (or cannot be made ready: it is then drawn anyway).
    warm: function (thing) {
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(film.renderTarget1);       // ready for the film's own picture, which is where the map is drawn
      const ready = renderer.compileAsync(thing, camera, scene);
      renderer.setRenderTarget(before);
      return ready.catch(function () { /* drawn anyway */ });
    },
    // Gathers the shadows on the land around a point (x, y, z) out to `span` kilometres, or, given
    // nothing, spreads them over the whole map again. They move only when the view has moved enough.
    gatherShadows: function (to) {
      if (!to && !spot) return;
      if (to && spot && Math.hypot(to.x - spot.x, to.z - spot.z) < spot.span * 0.12 && to.span < spot.span * 1.05 && to.span > spot.span * 0.6) return;
      spot = to ? { x: to.x, y: to.y, z: to.z, span: to.span * 1.25 } : null;
      aim();
      renderer.shadowMap.needsUpdate = true;
    },
    // Which way the sun lies across the ground, as a step east and a step south.
    sunWay: function () { const size = Math.hypot(sunAt.x, sunAt.z) || 1; return [sunAt.x / size, sunAt.z / size]; },
    resize: function (wide, high, sharp) {
      renderer.setPixelRatio(sharp);
      renderer.setSize(wide, high, false);
      film.setPixelRatio(sharp);
      film.setSize(wide, high);
      if (focus) focus.material.uniforms.uShape.value.set(high / wide, 1);
    },
    // Draws one picture. `far` is how far the camera is from what it looks at; `thick` is how thick the haze is.
    render: function (seconds, far, thick) {
      shared.uSeconds.value = seconds;
      finish.uniforms.uTime.value = seconds % 10;
      // The clouds drift slowly east. Their shadows fall away from the sun, farther the lower it is.
      const driftX = seconds * 0.11, driftZ = seconds * 0.03;
      const lean = CLOUD_HIGH / Math.max(Math.tan(Math.max(now.sunHigh, 6) * Math.PI / 180), 0.1);
      puffPaint.uniforms.uDrift.value.set(driftX, driftZ);
      shared.uCloud.value.set((-driftX + sunAt.x / Math.hypot(sunAt.x, sunAt.z) * lean) / CLOUD_EVERY, (-driftZ + sunAt.z / Math.hypot(sunAt.x, sunAt.z) * lean) / CLOUD_EVERY, 0.20 + now.sunStrength * 0.05);
      puffPaint.uniforms.uSunSeen.value.copy(seenSun.copy(sunAt).transformDirection(camera.matrixWorldInverse));
      puffPaint.uniforms.uThick.value = thick;
      // From high above, the clouds thin out so that the whole map can still be read. Their shadows stay.
      puffPaint.uniforms.uShow.value = 1 - Math.min(Math.max((far - 26) / 40, 0), 1) * 0.78;
      if (glow) glow.strength = now.glow * (far < 4 ? 0.4 : 1);      // close in, bright roofs and walls would otherwise bloom too much
      if (focus) {
        focus.material.uniforms.uFocus.value = far;
        focus.material.uniforms.uMost.value = far < 1.5 ? 0.0022 : far < 30 ? 0.0040 : 0;      // soft focus only in the close views, and gentler in the closest
      }
      film.render();
    }
  };
}
