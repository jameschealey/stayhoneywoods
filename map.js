// The map in "The area". site.js fetches this file only when a visitor scrolls near that section.
// It does three things:
//   1. Turns the list of places in index.html into a row of buttons and one detail card.
//   2. Builds the land in 3D with three.js: real heights, aerial photographs, sky and low sun,
//      shining water, trees, roads, and a small model standing at each place.
//   3. Moves the camera: an opening sweep, a tour, a dive to the place you choose with the driving
//      route drawn in, and turning or zooming by hand.
// Part 1 needs nothing else. Parts 2 and 3 fetch three.js (kept in vendor/three/), the map's data
// and its pictures, all from this site. Without 3D (an older browser, or a visitor who has asked
// for less motion) parts 2 and 3 are skipped and the drawn map in index.html stays in view.
(function () {
  var VERSION = '4';      // raise this when map-data.js or map-miniatures.js changes, so browsers fetch them afresh

  var atlas = document.getElementById('atlas');
  if (!atlas || atlas.classList.contains('is-live')) return;
  var stage = atlas.querySelector('.atlas__stage');
  var cards = Array.prototype.slice.call(atlas.querySelectorAll('.places li'));
  var chosen = -1;      // which place is chosen; -1 is the whole map
  var view = null;      // the 3D view, once it is running

  // 1. Buttons and cards. Each place in the list gets a button; "Whole map" comes first.
  var picker = document.createElement('div');
  picker.className = 'atlas__picker';
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Places on the map');
  function addButton(label, index) {
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', function () {
      if (view) view.stopTour();
      choose(index);
    });
    picker.appendChild(button);
    return button;
  }
  var buttons = [addButton('Whole map', -1)].concat(cards.map(function (card, index) {
    return addButton(card.querySelector('h3').textContent, index);
  }));
  atlas.insertBefore(picker, atlas.firstChild);
  atlas.classList.add('is-live');

  function choose(index) {
    chosen = index;
    cards.forEach(function (card, at) { card.classList.toggle('is-active', at === index); });
    buttons.forEach(function (button, at) { button.setAttribute('aria-pressed', at - 1 === index ? 'true' : 'false'); });
    if (view) view.flyTo(index);
  }
  choose(-1);

  // 2. The land in 3D. If any step here is not possible, the drawn map simply stays.
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!document.createElement('canvas').getContext('webgl2')) return;     // no 3D in this browser, so fetch nothing more
  var small = Math.min(window.innerWidth, window.innerHeight) < 700;     // phones get lighter pictures and fewer trees
  function picture(address) {
    return new Promise(function (resolve, reject) {
      var made = new Image();
      made.onload = function () { resolve(made); };
      made.onerror = reject;
      made.src = address;
    });
  }
  Promise.all([
    import('./vendor/three/three.module.js'), import('./vendor/three/Sky.js'),
    import('./map-data.js?v=' + VERSION), import('./map-miniatures.js?v=' + VERSION),
    picture('images/map/heights.webp'), picture('images/map/cover.webp'), picture('images/map/land-' + (small ? 2048 : 4096) + '.webp')
  ]).then(function (got) {
    view = build(got[0], got[1].Sky, got[2].default, got[3].makeMiniature, got[4], got[5], got[6]);
  }).catch(function () { view = null; });

  function build(THREE, Sky, DATA, makeMiniature, heights, cover, landPhoto) {
    var KM_WIDE = DATA.km[0], KM_DEEP = DATA.km[1];
    var TALLER = 2.2;                 // hills are drawn this many times taller than life, so they read
    var canvas = document.createElement('canvas');
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });     // fails here if the browser has no 3D
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.5;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;       // the sun and the land do not move, so shadows are worked out once
    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(36, 1, 0.1, 9000);

    // Read the two data pictures. Heights: the grey is the square root of the height, white being DATA.top metres.
    var across = heights.naturalWidth, down = heights.naturalHeight;
    var reader = document.createElement('canvas');
    reader.width = across; reader.height = down;
    var pen = reader.getContext('2d', { willReadFrequently: true });
    function read(source) {
      pen.drawImage(source, 0, 0, across, down);
      return pen.getImageData(0, 0, across, down).data;
    }
    var pixels = read(heights), covering = read(cover), colours = read(landPhoto);
    var metres = new Float32Array(across * down), spare = new Float32Array(across * down);
    var i, j, k;
    for (k = 0; k < metres.length; k++) metres[k] = Math.pow(pixels[k * 4] / 255, 2) * DATA.top;
    // Smooth it twice, which hides the steps left by storing heights as 256 shades of grey.
    for (var pass = 0; pass < 2; pass++) {
      for (j = 0; j < down; j++) {
        for (i = 0; i < across; i++) {
          var l = Math.max(i - 1, 0), r = Math.min(i + 1, across - 1), u = Math.max(j - 1, 0), d = Math.min(j + 1, down - 1);
          spare[j * across + i] = (metres[j * across + i] * 4 + (metres[j * across + l] + metres[j * across + r] + metres[u * across + i] + metres[d * across + i]) * 2 +
            metres[u * across + l] + metres[u * across + r] + metres[d * across + l] + metres[d * across + r]) / 16;
        }
      }
      var swap = metres; metres = spare; spare = swap;
    }
    // Height in metres at a point on the map, where x and z are kilometres from its centre.
    function heightAt(x, z) {
      var fx = Math.min(Math.max((x / KM_WIDE + 0.5) * (across - 1), 0), across - 1.001);
      var fy = Math.min(Math.max((z / KM_DEEP + 0.5) * (down - 1), 0), down - 1.001);
      var x0 = Math.floor(fx), y0 = Math.floor(fy), a = fx - x0, b = fy - y0, at = y0 * across + x0;
      return (metres[at] * (1 - a) + metres[at + 1] * a) * (1 - b) + (metres[at + across] * (1 - a) + metres[at + across + 1] * a) * b;
    }
    function lift(x, z) { return heightAt(x, z) / 1000 * TALLER; }
    function pixelAt(x, z) {            // which pixel of the data pictures a point falls on, or -1 if off the map
      var column = Math.round((x / KM_WIDE + 0.5) * (across - 1)), row = Math.round((z / KM_DEEP + 0.5) * (down - 1));
      return column < 0 || row < 0 || column >= across || row >= down ? -1 : (row * across + column) * 4;
    }
    function isWoods(x, z) { var at = pixelAt(x, z); return at >= 0 && covering[at] > 90 && covering[at] < 170; }

    // The sky, with a low sun in the west-south-west, and the light it gives.
    var sunAt = new THREE.Vector3(-0.92, 0.22, 0.33).normalize();
    var sky = new Sky();
    sky.scale.setScalar(6000);
    sky.material.uniforms.turbidity.value = 4;
    sky.material.uniforms.rayleigh.value = 2.2;
    sky.material.uniforms.mieCoefficient.value = 0.006;
    sky.material.uniforms.mieDirectionalG.value = 0.82;
    sky.material.uniforms.sunPosition.value.copy(sunAt);
    var skyOnly = new THREE.Scene();
    skyOnly.add(sky);
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(skyOnly).texture;    // what the water reflects
    scene.add(sky);
    var HAZE = new THREE.Color(0.72, 0.64, 0.56);
    scene.fog = new THREE.FogExp2(HAZE, 0.004);
    scene.add(new THREE.HemisphereLight(0xbfd0ea, 0x6b5a40, 0.55));
    var sun = new THREE.DirectionalLight(0xffd9a8, 4.4);
    sun.position.copy(sunAt).multiplyScalar(160);
    sun.castShadow = true;
    sun.shadow.mapSize.set(small ? 2048 : 4096, small ? 2048 : 4096);
    sun.shadow.camera.left = -KM_WIDE * 0.62; sun.shadow.camera.right = KM_WIDE * 0.62;
    sun.shadow.camera.top = KM_DEEP * 0.62; sun.shadow.camera.bottom = -KM_DEEP * 0.62;
    sun.shadow.camera.near = 40; sun.shadow.camera.far = 320;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.12;
    scene.add(sun);

    // The land is a sheet of points lifted to the right heights. This makes one, with so many points across.
    function sheetOf(columns) {
      var rows = Math.round(columns * down / across);
      var spots = new Float32Array(columns * rows * 3), slopes = new Float32Array(columns * rows * 3), laid = new Float32Array(columns * rows * 2);
      var joins = new Uint32Array((columns - 1) * (rows - 1) * 6), filled = 0;
      var stepX = KM_WIDE / (columns - 1), stepZ = KM_DEEP / (rows - 1);
      for (var j = 0; j < rows; j++) {
        for (var i = 0; i < columns; i++) {
          var x = i * stepX - KM_WIDE / 2, z = j * stepZ - KM_DEEP / 2, at = j * columns + i;
          spots[at * 3] = x; spots[at * 3 + 1] = lift(x, z); spots[at * 3 + 2] = z;
          var sx = (lift(x - stepX, z) - lift(x + stepX, z)) / (2 * stepX), sz = (lift(x, z - stepZ) - lift(x, z + stepZ)) / (2 * stepZ);
          var size = Math.hypot(sx, 1, sz);
          slopes[at * 3] = sx / size; slopes[at * 3 + 1] = 1 / size; slopes[at * 3 + 2] = sz / size;
          laid[at * 2] = i / (columns - 1); laid[at * 2 + 1] = 1 - j / (rows - 1);
          if (i && j) {
            joins[filled++] = at - columns - 1; joins[filled++] = at - 1; joins[filled++] = at - columns;
            joins[filled++] = at - columns; joins[filled++] = at - 1; joins[filled++] = at;
          }
        }
      }
      var made = new THREE.BufferGeometry();
      made.setAttribute('position', new THREE.BufferAttribute(spots, 3));
      made.setAttribute('normal', new THREE.BufferAttribute(slopes, 3));
      made.setAttribute('uv', new THREE.BufferAttribute(laid, 2));
      made.setIndex(new THREE.BufferAttribute(joins, 1));
      return made;
    }
    // The land itself, with the aerial photograph laid over it. Phones get a lighter sheet.
    var COLUMNS = small ? 400 : 560, ROWS = Math.round(COLUMNS * down / across);
    var sheet = sheetOf(COLUMNS), spots = sheet.attributes.position.array;
    function photoOf(image) {
      var made = new THREE.Texture(image);
      made.colorSpace = THREE.SRGBColorSpace;
      made.anisotropy = renderer.capabilities.getMaxAnisotropy();      // keeps the photo sharp where it is seen at a slant
      made.needsUpdate = true;
      return made;
    }
    var land = new THREE.Mesh(sheet, new THREE.MeshStandardMaterial({ map: photoOf(landPhoto), roughness: 1, metalness: 0 }));
    land.castShadow = true; land.receiveShadow = true;
    scene.add(land);

    // The cut sides of the slab, and the dark table it stands on.
    var edge = [], edgeJoins = [];
    function side(fromI, fromJ, stepI, stepJ, count) {
      for (var n = 0; n < count; n++) {
        var top = ((fromJ + stepJ * n) * COLUMNS + fromI + stepI * n) * 3, base = edge.length / 3;
        edge.push(spots[top], spots[top + 1], spots[top + 2], spots[top], -1.6, spots[top + 2]);
        if (n) edgeJoins.push(base - 2, base - 1, base, base, base - 1, base + 1);
      }
    }
    side(0, 0, 1, 0, COLUMNS); side(0, ROWS - 1, 1, 0, COLUMNS); side(0, 0, 0, 1, ROWS); side(COLUMNS - 1, 0, 0, 1, ROWS);
    var wall = new THREE.BufferGeometry();
    wall.setAttribute('position', new THREE.Float32BufferAttribute(edge, 3));
    wall.setIndex(edgeJoins);
    scene.add(new THREE.Mesh(wall, new THREE.MeshBasicMaterial({ color: 0x1c150e, side: THREE.DoubleSide })));
    var ROOM = new THREE.Color(0x15130e), FAR_LAND = new THREE.Color(0.58, 0.53, 0.47);
    var table = new THREE.Mesh(new THREE.CircleGeometry(4000, 48), new THREE.MeshBasicMaterial({ color: 0x15130e }));
    table.rotation.x = -Math.PI / 2;
    table.position.y = -1.6;
    scene.add(table);

    // Water: a second sheet, shiny, showing only where the cover picture or the heights say there is water.
    function drawn(width, height, paint) {         // a small picture made here, for use as a texture
      var made = document.createElement('canvas');
      made.width = width; made.height = height;
      var brush = made.getContext('2d'), image = brush.createImageData(width, height);
      paint(image.data);
      brush.putImageData(image, 0, 0);
      return new THREE.CanvasTexture(made);
    }
    var wet = drawn(across, down, function (out) {
      for (var n = 0; n < across * down; n++) {
        var shade = covering[n * 4] > 200 || metres[n] < 2.2 ? 255 : 0;
        out[n * 4] = out[n * 4 + 1] = out[n * 4 + 2] = shade; out[n * 4 + 3] = 255;
      }
    });
    var ripples = drawn(128, 128, function (out) {        // small waves, as a pattern of tilts
      function wave(px, py) {
        var turn = Math.PI * 2 / 128;       // whole numbers of waves across the picture, so it repeats without a seam
        return Math.sin((px * 5 + py * 3) * turn) + Math.sin((py * 7 - px * 3) * turn) * 0.8 + Math.sin((px * 11 + py * 2) * turn) * 0.5 + Math.sin((px * 4 - py * 9) * turn) * 0.4;
      }
      for (var py = 0; py < 128; py++) {
        for (var px = 0; px < 128; px++) {
          var n = (py * 128 + px) * 4;
          out[n] = 128 + (wave(px + 1, py) - wave(px - 1, py)) * 60; out[n + 1] = 128 + (wave(px, py + 1) - wave(px, py - 1)) * 60;
          out[n + 2] = 255; out[n + 3] = 255;
        }
      }
    });
    ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping;
    ripples.repeat.set(KM_WIDE * 30, KM_DEEP * 30);
    ripples.anisotropy = renderer.capabilities.getMaxAnisotropy();
    var water = new THREE.Mesh(sheetOf(small ? 200 : 280), new THREE.MeshStandardMaterial({     // water is flat, so a coarser sheet will do
      color: 0x1b3a46, roughness: 0.07, metalness: 0, envMapIntensity: 1.5,
      alphaMap: wet, transparent: true, depthWrite: false,
      normalMap: ripples, normalScale: new THREE.Vector2(0.09, 0.09),
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    }));
    water.position.y = 0.02;          // just clear of the land, so the two never flicker against each other
    scene.add(water);

    // Roads, railways and rivers are ribbons that follow the land. Each widens with distance so it never thins to nothing.
    var ribbonPaint = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: { uPixel: { value: 0.001 }, uHaze: { value: HAZE }, uThick: { value: 0.004 } },
      vertexShader:
        'attribute vec3 side; attribute float kind;\n' +
        'uniform float uPixel; varying float vKind; varying float vAcross; varying float vFar;\n' +
        'const float WIDE[8] = float[8](0.030, 0.024, 0.018, 0.012, 0.012, 0.022, 0.010, 0.034);\n' +     // kilometres, by kind
        'const float LEAST[8] = float[8](1.5, 1.4, 1.1, 0.8, 0.9, 1.1, 0.6, 3.0);\n' +                    // screen pixels, by kind
        'void main() {\n' +
        '  int k = int(kind);\n' +
        '  vFar = distance(cameraPosition, position);\n' +
        '  vec3 at = position + side * max(WIDE[k], vFar * uPixel * LEAST[k]) * 0.5;\n' +
        '  vKind = float(k); vAcross = (fract(kind) - 0.5) * 4.0;\n' +
        '  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);\n' +
        '}',
      fragmentShader:
        'uniform vec3 uHaze; uniform float uThick; varying float vKind; varying float vAcross; varying float vFar;\n' +
        'void main() {\n' +
        '  vec3 paint = vec3(0.10, 0.20, 0.24); float strength = 0.38;\n' +                               // rivers and streams
        '  if (vKind > 6.5) { paint = vec3(1.9, 1.05, 0.22) * (1.0 - 0.35 * abs(vAcross)); strength = 0.96; }\n' +   // the driving route, in honey
        '  else if (vKind < 0.5) { paint = vec3(0.95, 0.82, 0.62); strength = 0.60; }\n' +                // parkways
        '  else if (vKind < 2.5) { paint = vec3(0.93, 0.90, 0.84); strength = vKind < 1.5 ? 0.55 : 0.42; }\n' +      // main roads
        '  else if (vKind < 3.5) { paint = vec3(0.90, 0.87, 0.80); strength = 0.20; }\n' +                // smaller roads
        '  else if (vKind < 4.5) { paint = vec3(0.05, 0.045, 0.04); strength = 0.55; }\n' +               // railways
        '  float haze = 1.0 - exp(-uThick * uThick * vFar * vFar);\n' +
        '  gl_FragColor = vec4(mix(paint, uHaze, haze), strength * (1.0 - haze * 0.5));\n' +
        '  #include <tonemapping_fragment>\n' +
        '  #include <colorspace_fragment>\n' +
        '}'
    });
    // Turns stored lines into one ribbon shape. Each stored line is: kind, first point, then steps from point to point.
    function ribbon(lines, raise) {
      var points = [], sides = [], kinds = [], joined = [];
      lines.forEach(function (line) {
        var kind = line[0], gx = line[1], gy = line[2], path = [];
        function add(px, py) {
          var x = (px / DATA.grid - 0.5) * KM_WIDE, z = (py / DATA.grid - 0.5) * KM_DEEP;
          if (path.length) {            // add points in between, so a long straight still follows the hills
            var last = path[path.length - 1], pieces = Math.ceil(Math.hypot(x - last[0], z - last[1]) / 0.15);
            for (var p = 1; p < pieces; p++) path.push([last[0] + (x - last[0]) * p / pieces, last[1] + (z - last[1]) * p / pieces]);
          }
          path.push([x, z]);
        }
        add(gx, gy);
        for (var n = 3; n < line.length; n += 2) { gx += line[n]; gy += line[n + 1]; add(gx, gy); }
        path.forEach(function (spot, at) {
          var before = path[Math.max(at - 1, 0)], after = path[Math.min(at + 1, path.length - 1)];
          var dx = after[0] - before[0], dz = after[1] - before[1], length = Math.hypot(dx, dz) || 1;
          var y = lift(spot[0], spot[1]) + raise, base = points.length / 3;
          points.push(spot[0], y, spot[1], spot[0], y, spot[1]);
          sides.push(-dz / length, 0, dx / length, dz / length, 0, -dx / length);
          kinds.push(kind + 0.25, kind + 0.75);       // the quarter and three-quarters mark the ribbon's two edges
          if (at) joined.push(base - 2, base - 1, base, base, base - 1, base + 1);
        });
      });
      var shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      shape.setAttribute('side', new THREE.Float32BufferAttribute(sides, 3));
      shape.setAttribute('kind', new THREE.Float32BufferAttribute(kinds, 1));
      shape.setIndex(joined);
      var made = new THREE.Mesh(shape, ribbonPaint);
      made.frustumCulled = false;
      return made;
    }
    scene.add(ribbon(DATA.lines, 0.02));

    // The places. Each card in the list gives its position and its kind of model; each gets a pin over the map.
    function northing(lat) { return Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)); }
    function spotOf(lat, lon) {
      var x = ((lon - DATA.box[0]) / (DATA.box[1] - DATA.box[0]) - 0.5) * KM_WIDE;
      var z = ((northing(DATA.box[2]) - northing(lat)) / (northing(DATA.box[2]) - northing(DATA.box[3])) - 0.5) * KM_DEEP;
      return { x: x, y: lift(x, z), z: z };
    }
    function plain(text) { return text.replace(/[‘’]/g, "'"); }      // so Wing’s and Wing's match
    var pins = document.createElement('div');
    pins.className = 'atlas__pins';
    var places = cards.map(function (card, index) {
      var place = spotOf(Number(card.dataset.lat), Number(card.dataset.lon));
      var name = card.querySelector('h3').textContent;
      place.home = card.hasAttribute('data-home');
      place.route = (DATA.routes || {})[plain(name)];
      place.pin = document.createElement('button');
      place.pin.type = 'button';
      place.pin.className = 'atlas__pin' + (place.home ? ' atlas__pin--home' : '');
      place.pin.tabIndex = -1;                 // keyboard users have the row of buttons above the map
      place.pin.setAttribute('aria-hidden', 'true');
      var label = place.pin.appendChild(document.createElement('span'));
      label.textContent = name;
      if (place.route) {             // the drive from the house: on the pin, and as a line in the card
        label.appendChild(document.createElement('small')).textContent = Math.round(place.route.miles) + ' mi';
        var drive = document.createElement('p');
        drive.className = 'places__drive';
        drive.textContent = 'About ' + Math.round(place.route.miles) + ' miles from the house, ' + place.route.minutes + ' minutes by car';
        card.insertBefore(drive, card.querySelector('.places__kind').nextSibling);
      }
      place.pin.addEventListener('click', function () { stopTour(); choose(index); });
      pins.appendChild(place.pin);
      // The small model that stands at the place. Two places that are very close are nudged apart so both can be seen.
      place.model = makeMiniature(THREE, card.dataset.kind || '');
      place.model.scale.setScalar(place.home ? 0.5 : 0.42);
      return place;
    });
    places.forEach(function (place, index) {
      var px = place.x, pz = place.z;
      places.forEach(function (other, at) {
        var gap = Math.hypot(other.x - place.x, other.z - place.z);
        if (at !== index && gap < 0.6) { px += (place.x - other.x) / gap * 0.22; pz += (place.z - other.z) / gap * 0.22; }
      });
      // It stands on a round base, like a game piece, set at the highest ground beneath it so it never sinks into a slope.
      var reach = place.model.scale.x * 0.6, ground = lift(px, pz);
      for (var turn = 0; turn < 6.28; turn += 0.785) ground = Math.max(ground, lift(px + Math.cos(turn) * reach, pz + Math.sin(turn) * reach));
      var base = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.7, 0.5, 40), new THREE.MeshStandardMaterial({ color: 0x3a3229, roughness: 0.85 }));
      base.position.y = -0.25;
      base.castShadow = true; base.receiveShadow = true;
      place.model.add(base);
      place.model.rotation.y = Math.PI / 2;        // the models' fronts face the camera, which stands to the east
      place.model.position.set(px, ground + 0.004, pz);
      place.top = ground + place.model.scale.x * 0.95;      // the pin's label floats just above the model
      scene.add(place.model);
    });
    // The names of towns, ranges and waters. They are lettering only: they cannot be chosen.
    var names = DATA.names.map(function (name) {
      var spot = spotOf(name[2], name[3]);
      spot.y += name[1] === 'range' ? 0.4 : 0.05;
      spot.kind = name[1];
      spot.label = document.createElement('span');
      spot.label.className = 'atlas__name atlas__name--' + name[1];
      spot.label.textContent = name[0];
      spot.label.setAttribute('aria-hidden', 'true');
      pins.appendChild(spot.label);
      return spot;
    });

    // Trees stand in the woods within a few kilometres of each place, which is where the camera comes close.
    // Each takes its colour from the photograph beneath it, so the woods keep their real look.
    function chance(a, b) { var s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); }
    var SPACING = small ? 0.09 : 0.055, REACH = 3.2, planted = [], taken = {};
    places.forEach(function (place) {
      for (var cz = Math.floor((place.z - REACH) / SPACING); cz <= (place.z + REACH) / SPACING; cz++) {
        for (var cx = Math.floor((place.x - REACH) / SPACING); cx <= (place.x + REACH) / SPACING; cx++) {
          var key = cx * 100000 + cz;
          var tx = (cx + chance(cx, cz)) * SPACING, tz = (cz + chance(cz, cx)) * SPACING;
          if (taken[key] || Math.hypot(tx - place.x, tz - place.z) > REACH) continue;
          taken[key] = 1;
          if (isWoods(tx, tz)) planted.push([tx, tz, chance(cx + 7, cz + 3)]);
        }
      }
    });
    var trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), planted.length);
    var setting = new THREE.Object3D(), tint = new THREE.Color();
    planted.forEach(function (tree, n) {
      var crown = 0.011 + tree[2] * 0.008;
      setting.position.set(tree[0], lift(tree[0], tree[1]) + crown * 0.9, tree[1]);
      setting.scale.set(crown, crown * 1.7, crown);
      setting.rotation.y = tree[2] * 6.28;
      setting.updateMatrix();
      trees.setMatrixAt(n, setting.matrix);
      var at = pixelAt(tree[0], tree[1]), lighter = 1.05 + tree[2] * 0.45;
      tint.setRGB(colours[at] / 255, colours[at + 1] / 255, colours[at + 2] / 255, THREE.SRGBColorSpace).multiplyScalar(lighter);
      trees.setColorAt(n, tint);
    });
    trees.receiveShadow = true;
    scene.add(trees);

    // A sharper photograph around a place, laid over the land when the camera goes there.
    var fade = drawn(64, 64, function (out) {        // clear at the edges, so the square blends into the land around it
      for (var n = 0; n < 64 * 64; n++) {
        var fx = Math.min(n % 64, 63 - n % 64) / 9, fy = Math.min(Math.floor(n / 64), 63 - Math.floor(n / 64)) / 9;
        out[n * 4] = out[n * 4 + 1] = out[n * 4 + 2] = Math.min(1, fx, fy) * 255; out[n * 4 + 3] = 255;
      }
    });
    var squares = {}, loaded = [];
    function sharpen(place) {
      var square = DATA.patches.filter(function (patch) {
        var px = place.x / KM_WIDE + 0.5, pz = place.z / KM_DEEP + 0.5;
        return px > patch[1] && px < patch[3] && pz > patch[2] && pz < patch[4];
      })[0];
      if (!square || squares[square[0]]) return;
      squares[square[0]] = true;
      picture('images/map/near-' + square[0] + '-2048.webp').then(function (image) {
        var STEPS = 120, points = [], normals = [], lay = [], joined = [];
        for (var row = 0; row <= STEPS; row++) {
          for (var column = 0; column <= STEPS; column++) {
            var x = ((square[1] + (square[3] - square[1]) * column / STEPS) - 0.5) * KM_WIDE;
            var z = ((square[2] + (square[4] - square[2]) * row / STEPS) - 0.5) * KM_DEEP;
            var sx = (lift(x - 0.05, z) - lift(x + 0.05, z)) / 0.1, sz = (lift(x, z - 0.05) - lift(x, z + 0.05)) / 0.1, size = Math.hypot(sx, 1, sz);
            points.push(x, lift(x, z) + 0.012, z);
            normals.push(sx / size, 1 / size, sz / size);
            lay.push(column / STEPS, 1 - row / STEPS);
            if (row && column) {
              var corner = row * (STEPS + 1) + column;
              joined.push(corner - STEPS - 2, corner - 1, corner - STEPS - 1, corner - STEPS - 1, corner - 1, corner);
            }
          }
        }
        var shape = new THREE.BufferGeometry();
        shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
        shape.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
        shape.setAttribute('uv', new THREE.Float32BufferAttribute(lay, 2));
        shape.setIndex(joined);
        var mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({
          map: photoOf(image), alphaMap: fade, transparent: true, depthWrite: false, roughness: 1, metalness: 0,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        }));
        mesh.receiveShadow = true;
        mesh.renderOrder = -1;                  // under the water and the roads
        scene.add(mesh);
        loaded.push([square[0], mesh]);
        if (loaded.length > (small ? 2 : 4)) {  // keep only the last few, to spare the device's memory
          var old = loaded.shift();
          scene.remove(old[1]);
          old[1].material.map.dispose(); old[1].material.dispose(); old[1].geometry.dispose();
          squares[old[0]] = false;
        }
        ask();
      }).catch(function () { squares[square[0]] = false; });
    }

    // The buttons on the map: the tour, and nearer or farther.
    function control(className, text, label, action) {
      var made = document.createElement('button');
      made.type = 'button';
      made.className = className;
      made.textContent = text;
      if (label) made.setAttribute('aria-label', label);
      made.addEventListener('click', action);
      return made;
    }
    var tourButton = control('atlas__tour', 'Play tour', '', function () { if (touring) stopTour(); else startTour(); });
    var zooms = document.createElement('div');
    zooms.className = 'atlas__zoom';
    zooms.appendChild(control('', '+', 'Move closer', function () { takeOver(); zoom(0.7); }));
    zooms.appendChild(control('', '−', 'Move farther away', function () { takeOver(); zoom(1 / 0.7); }));
    stage.appendChild(canvas);
    stage.appendChild(pins);
    stage.appendChild(tourButton);
    stage.appendChild(zooms);
    atlas.classList.add('is-3d');

    // 3. The camera. It looks at a point on the land from some distance, tilt and compass turn.
    var wide = 1, high = 1;           // the size of the stage in screen pixels
    function wholeMap() {
      // A wide stage looks across the map; a squarer one (a phone) looks down on it more, to fill the space.
      var squarer = Math.min(Math.max((high / wide - 0.56) / 0.44, 0), 1);
      return { x: 0, y: 0, z: 5 - squarer * 3, far: KM_WIDE * 1.1 * Math.max(1, 1.8 * high / wide), tilt: 0.7 + squarer * 0.32, turn: 0 };
    }
    function closeTo(index) {
      var place = places[index];
      // Stand east of the place and look west, toward the Hudson and the Catskills, a little differently each time.
      return { x: place.x, y: place.y, z: place.z, far: place.home ? 5.4 : 4.4, tilt: place.home ? 0.32 : 0.27, turn: 1.57 + (index % 3 - 1) * 0.42 };
    }
    var rig = wholeMap();
    var flight = null;                // a move in progress: from, to, how long, and what to do after
    var wait = null;                  // a pause in progress: how long is left, and what to do after
    var route = null;                 // the driving route on show, and how much of it is drawn so far
    var touring = false, started = false, onScreen = false, asked = 0, before = 0, clock = 0;
    var drawnOnce = false;
    var byHand = false;               // has the visitor turned or zoomed the map themselves since the last flight?
    var spot = new THREE.Vector3();

    function draw() {
      var eyeX = rig.x + rig.far * Math.cos(rig.tilt) * Math.sin(rig.turn), eyeZ = rig.z + rig.far * Math.cos(rig.tilt) * Math.cos(rig.turn);
      camera.position.set(eyeX, Math.max(rig.y + rig.far * Math.sin(rig.tilt), lift(eyeX, eyeZ) + 0.25), eyeZ);     // never under the ground
      camera.lookAt(rig.x, rig.y, rig.z);
      camera.updateMatrixWorld();
      // The air is hazier when the camera is low and close, and clearer from high above.
      scene.fog.density = ribbonPaint.uniforms.uThick.value = 0.26 / (rig.far * 1.7 + 40);
      ribbonPaint.uniforms.uPixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / high;
      trees.visible = rig.far < 30;
      // The models are many small parts, so only the ones near the camera's view are drawn.
      places.forEach(function (place) {
        place.model.visible = !drawnOnce || (rig.far < 40 && Math.hypot(place.x - rig.x, place.z - rig.z) < rig.far * 4 + 8);
      });
      drawnOnce = true;                // the very first picture draws them all, so that each casts its shadow
      // From high above the table is dark, like a room. From low down it turns to far-off land, so the horizon reads.
      table.material.color.lerpColors(FAR_LAND, ROOM, Math.min(Math.max((rig.far - 12) / 40, 0), 1));
      renderer.render(scene, camera);

      // Move each pin and each name to where it now sits on the screen.
      function onScreenAt(point) {
        spot.set(point.x, point.y, point.z).applyMatrix4(camera.matrixWorldInverse);
        var depth = -spot.z;
        spot.applyMatrix4(camera.projectionMatrix);
        return [(spot.x + 1) / 2 * wide, (1 - spot.y) / 2 * high, depth];
      }
      var shown = [];
      places.forEach(function (place, index) {
        var at = onScreenAt({ x: place.x, y: place.top, z: place.z }), sx = at[0], sy = at[1];
        // In a close view, places far behind the chosen one would pile up on the horizon, so they hide.
        var inView = at[2] > 0 && sx > -20 && sx < wide + 20 && sy > 0 && sy < high + 20 && (index === chosen || at[2] < rig.far * 4 + 12);
        place.pin.hidden = !inView;
        if (!inView) return;
        // If this label would sit on one already placed, it goes up a step.
        var step = 0;
        function clash(other) { return Math.abs(other[0] - sx) < 160 && Math.abs(other[1] - other[2] * 26 - sy + step * 26) < 24; }
        while (step < 4 && shown.some(clash)) step++;
        shown.push([sx, sy, step]);
        place.pin.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px) translate(-50%, -100%)';
        place.pin.style.zIndex = Math.round(1000 - at[2] * 10);
        place.pin.style.setProperty('--step', step);
        place.pin.classList.toggle('is-active', index === chosen);
      });
      names.forEach(function (name) {
        var at = onScreenAt(name);
        var reach = name.kind === 'town' ? rig.far * 4 + 12 : rig.far * 4 + 70;
        // It must fit inside the stage, clear of the buttons in the top right corner.
        var inView = at[2] > 0 && at[0] > 95 && at[0] < wide - 95 && at[1] > 14 && at[1] < high - 14 && at[2] < reach && !(at[0] > wide - 290 && at[1] < 74);
        // A name gives way to any pin it would sit under.
        inView = inView && !shown.some(function (pin) { return Math.abs(pin[0] - at[0]) < 120 && pin[1] - at[1] > -14 && pin[1] - at[1] < 70 + pin[2] * 26; });
        name.label.hidden = !inView;
        if (inView) name.label.style.transform = 'translate(' + at[0].toFixed(1) + 'px,' + at[1].toFixed(1) + 'px) translate(-50%, -50%)';
      });
    }

    function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function fly(to, time, after) {
      var turn = to.turn - rig.turn;                    // take the short way round
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      flight = { from: rig, to: to, turn: turn, time: time, done: 0, after: after };
      wait = null;
      byHand = false;
      ask();
    }
    function moving() {                 // is anything still in motion that needs another frame?
      return flight || wait || (route && route.shown < 1) || (chosen >= 0 && places[chosen].model.userData.tick);
    }
    function frame(now) {
      asked = 0;
      var passed = Math.min(now - (before || now), 60);
      before = now;
      if (!onScreen || document.hidden) { before = 0; return; }      // paused until the map is back in view
      clock += passed;
      if (flight) {
        flight.done = Math.min(flight.done + passed / flight.time, 1);
        var t = ease(flight.done), a = flight.from, b = flight.to;
        rig = {
          x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
          far: a.far * Math.pow(b.far / a.far, t),      // distance changes by ratio, so the dive feels even
          tilt: a.tilt + (b.tilt - a.tilt) * t, turn: a.turn + flight.turn * t
        };
        if (flight.done === 1) {
          var next = flight.after;
          flight = null;
          if (next) next();
        }
      } else if (wait) {
        if (touring && chosen >= 0) rig.turn += passed * 0.00003;      // a slow drift while the tour rests on a place
        wait.left -= passed;
        if (wait.left <= 0) {
          var then = wait.after;
          wait = null;
          then();
        }
      }
      if (route && route.shown < 1) {                   // the route draws itself, from the house to the place
        route.shown = Math.min(route.shown + passed / 2600, 1);
        route.mesh.geometry.setDrawRange(0, Math.floor(route.total * ease(route.shown) / 6) * 6);
      }
      places.forEach(function (place) { if (place.model.userData.tick) place.model.userData.tick(clock / 1000); });
      ripples.offset.set(clock * 0.0002, clock * 0.00012);
      draw();
      if (moving()) ask();
    }
    function ask() { if (!asked) asked = requestAnimationFrame(frame); }

    function showRoute(index) {
      if (route) { scene.remove(route.mesh); route.mesh.geometry.dispose(); route = null; }
      var found = index >= 0 && places[index].route;
      if (!found) return;
      var mesh = ribbon([[7].concat(found.line)], 0.035);
      route = { mesh: mesh, total: mesh.geometry.index.count, shown: 0 };
      mesh.geometry.setDrawRange(0, 0);
      mesh.renderOrder = 2;
      scene.add(mesh);
    }

    // The tour visits each place in turn, then returns to the whole map and stops.
    function tourStep(index) {
      if (!touring) return;
      if (index >= places.length) {
        stopTour();
        choose(-1);
        return;
      }
      choose(index);
      flight.after = function () { wait = { left: 4800, after: function () { tourStep(index + 1); } }; };
    }
    function startTour() {
      touring = true;
      tourButton.textContent = 'Pause tour';
      tourStep(chosen + 1);
    }
    function stopTour() {
      touring = false;
      wait = null;
      tourButton.textContent = 'Play tour';
    }

    // Turning and zooming by hand. One finger or the mouse turns the map; two fingers, or the buttons, zoom.
    // An up-and-down swipe on a phone still scrolls the page (see touch-action in styles.css).
    function takeOver() { stopTour(); flight = null; wait = null; byHand = true; }
    function zoom(by) {
      rig.far = Math.min(Math.max(rig.far * by, 3), wholeMap().far * 1.15);
      ask();
    }
    var fingers = {}, spread = 0;
    canvas.addEventListener('pointerdown', function (event) {
      try { canvas.setPointerCapture(event.pointerId); } catch (unsupported) { /* the drag still works while the pointer stays over the map */ }
      fingers[event.pointerId] = [event.clientX, event.clientY];
      takeOver();
    });
    canvas.addEventListener('pointermove', function (event) {
      var was = fingers[event.pointerId];
      if (!was) return;
      fingers[event.pointerId] = [event.clientX, event.clientY];
      var down = Object.keys(fingers).map(function (id) { return fingers[id]; });
      if (down.length === 1) {
        rig.turn -= (event.clientX - was[0]) * 0.006;
        rig.tilt = Math.min(Math.max(rig.tilt + (event.clientY - was[1]) * 0.005, 0.1), 1.4);
      } else if (down.length === 2) {
        var gap = Math.hypot(down[0][0] - down[1][0], down[0][1] - down[1][1]);
        if (spread) zoom(spread / gap);
        spread = gap;
      }
      ask();
    });
    ['pointerup', 'pointercancel'].forEach(function (name) {
      canvas.addEventListener(name, function (event) { delete fingers[event.pointerId]; spread = 0; });
    });
    canvas.addEventListener('wheel', function (event) {     // a pinch on a trackpad, or the wheel with Ctrl held
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      takeOver();
      zoom(Math.exp(event.deltaY * 0.01));
    }, { passive: false });

    function resize() {
      wide = stage.clientWidth; high = stage.clientHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));
      renderer.setSize(wide, high, false);
      camera.aspect = wide / high;
      camera.updateProjectionMatrix();
      if (chosen < 0 && !flight && !byHand) rig = wholeMap();
      before = 0;
      ask();
    }
    new ResizeObserver(resize).observe(stage);
    resize();
    renderer.shadowMap.needsUpdate = true;

    // The first time the map scrolls into view: start low over the Hudson, facing the Catskills, and rise.
    new IntersectionObserver(function (entries) {
      onScreen = entries[0].isIntersecting;
      if (!onScreen) return;
      before = 0;
      if (!started) {
        started = true;
        var river = places.filter(function (place) { return place.x < -5 && Math.abs(place.z) < 6; })[0] || places[0];      // the place on the river: Rhinecliff
        sharpen(river);
        rig = { x: river.x, y: river.y, z: river.z, far: 6.5, tilt: 0.16, turn: 1.45 };
        fly(wholeMap(), 5200, function () { wait = { left: 1100, after: function () { if (chosen < 0) startTour(); } }; });
      }
      ask();
    }, { threshold: 0.3 }).observe(stage);
    document.addEventListener('visibilitychange', ask);
    canvas.addEventListener('webglcontextlost', function () {      // the graphics card gave up: back to the drawn map
      atlas.classList.remove('is-3d');
      view = null;
    });

    return {
      stopTour: stopTour,
      flyTo: function (index) {
        showRoute(index);
        if (index >= 0) sharpen(places[index]);
        fly(index < 0 ? wholeMap() : closeTo(index), index < 0 ? 2400 : 2800, null);
      }
    };
  }
})();
