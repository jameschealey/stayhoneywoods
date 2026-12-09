// The map in "The area". site.js fetches this file only when a visitor scrolls near that section.
// It does three things:
//   1. Turns the list of places in index.html into a panel of rows that open to show their details.
//   2. Builds the land in 3D with three.js: real heights, aerial photographs (sharper ones are laid
//      down as the camera roams), sky and changing light, shining water, trees, roads, buildings
//      and moving traffic. Around each place the land is modelled closely (see map-close.js).
//   3. Moves the camera: an opening sweep, a tour, a dive to the place you choose with the driving
//      route drawn in, and turning or zooming by hand.
// Part 1 needs nothing else (in the Christmas season it also fetches map-season.js, the garland and carols; and a piano recording if a visitor asks for music). Parts 2 and 3 fetch three.js (kept in vendor/three/), the map's data
// and its pictures, all from this site. Without 3D (an older browser, or a visitor who has asked
// for less motion) parts 2 and 3 are skipped and the drawn map in index.html stays in view.
(function () {
  var VERSION = '10';      // raise this when any of the map's files change, so browsers fetch them afresh

  var atlas = document.getElementById('atlas');
  if (!atlas || atlas.classList.contains('is-live')) return;
  var stage = atlas.querySelector('.atlas__stage');
  var cards = Array.prototype.slice.call(atlas.querySelectorAll('.places li'));
  var chosen = -1;      // which place is chosen; -1 is the whole map
  var view = null;      // the 3D view, once it is running

  // 1. The list of places becomes a panel. Each place is a row: its name is a button, and choosing it
  //    opens the row to show the details and, in 3D, flies the camera there. Choosing it again closes it.
  var rows = cards.map(function (card, index) {
    var title = card.querySelector('h3'), row = document.createElement('button'), more = document.createElement('div');
    row.type = 'button';
    row.className = 'places__name';
    row.setAttribute('aria-expanded', 'false');
    row.appendChild(document.createElement('span')).textContent = title.textContent;
    title.textContent = '';
    title.appendChild(row);
    more.className = 'places__more';
    while (title.nextSibling) more.appendChild(title.nextSibling);
    card.appendChild(more);
    row.addEventListener('click', function () {
      if (view) view.stopTour();
      choose(chosen === index ? -1 : index);
    });
    return row;
  });
  function choose(index) {
    chosen = index;
    cards.forEach(function (card, at) {
      card.classList.toggle('is-active', at === index);
      rows[at].setAttribute('aria-expanded', at === index ? 'true' : 'false');
    });
    if (view) view.flyTo(index);
  }

  // The small square buttons in the corner of the map, each with a drawn sign.
  var SVG = 'http://www.w3.org/2000/svg';
  var SIGNS = {
    whole: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    play: 'M8 5l11 7-11 7z',
    pause: 'M8 5v14M16 5v14',
    light: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M6.300 6.300 4.900 4.900M19.100 19.100l-1.400-1.400M6.300 17.700l-1.400 1.400M19.100 4.900l-1.400 1.400M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
    nearer: 'M12 5v14M5 12h14',
    farther: 'M5 12h14',
    list: 'M4 7h16M4 12h16M4 17h16',
    music: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500a2 2 0 0 0 4 0M12 5V3.500'
  };
  function sign(button, name, label) {       // puts a sign and its meaning on a button
    button.textContent = '';
    var drawing = button.appendChild(document.createElementNS(SVG, 'svg'));
    drawing.setAttribute('viewBox', '0 0 24 24');
    drawing.setAttribute('aria-hidden', 'true');
    drawing.appendChild(document.createElementNS(SVG, 'path')).setAttribute('d', SIGNS[name]);
    button.setAttribute('aria-label', label);
    button.title = label;
  }
  var tools = document.createElement('div');
  tools.className = 'atlas__tools';
  function tool(name, label, action) {
    var made = tools.appendChild(document.createElement('button'));
    made.type = 'button';
    sign(made, name, label);
    made.addEventListener('click', action);
    return made;
  }
  stage.appendChild(tools);
  // Music, always off until a visitor asks for it. Each kind has a button at the top of the corner;
  // starting one stops any other, and none plays in a tab nobody is looking at. `player` has start() and stop().
  var players = [];
  function turn(entry, on) {
    if (on) players.forEach(function (other) { if (other.on) turn(other, false); });
    entry.on = on;
    if (on) entry.player.start(); else entry.player.stop();
    entry.button.setAttribute('aria-pressed', on ? 'true' : 'false');
    entry.button.setAttribute('aria-label', on ? 'Stop the music' : 'Play ' + entry.name);
    entry.button.title = entry.button.getAttribute('aria-label');
  }
  function music(signName, name, player) {
    var entry = { name: name, player: player, on: false };
    entry.button = tool(signName, 'Play ' + name, function () { turn(entry, !entry.on); });
    entry.button.setAttribute('aria-pressed', 'false');
    tools.insertBefore(entry.button, tools.children[players.length]);
    players.push(entry);
    return entry;
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) players.forEach(function (entry) { if (entry.on) turn(entry, false); });
  });
  // Music also falls silent while the map is scrolled out of sight, and picks up again when it is back.
  new IntersectionObserver(function (entries) {
    var away = !entries[0].isIntersecting;
    players.forEach(function (entry) { if (entry.on) { if (away) entry.player.stop(); else entry.player.start(); } });
  }).observe(stage);
  // A piano recording, fetched only when it is first asked for: Bach's Prelude in C major, played by
  // Kimiko Ishizaka, who gave the recording to the public domain.
  var piano = null;
  var pianoButton = music('music', 'piano music: Bach, Prelude in C major', {
    start: function () {
      if (!piano) { piano = new Audio('audio/bach-prelude-in-c.mp3'); piano.loop = true; }
      piano.play().catch(function () { if (pianoButton.on) turn(pianoButton, false); });      // the browser would not play it, so the button goes back to off
    },
    stop: function () { piano.pause(); }
  });
  // On a wide screen the panel lies over the map, and this button folds it away and brings it back.
  var fold = document.createElement('button');
  fold.type = 'button';
  fold.className = 'atlas__fold';
  fold.setAttribute('aria-expanded', 'true');
  sign(fold, 'list', 'Show or hide the list of places');
  fold.addEventListener('click', function () {
    fold.setAttribute('aria-expanded', atlas.classList.toggle('is-folded') ? 'false' : 'true');
    if (view) view.refit();
  });
  stage.appendChild(fold);
  atlas.classList.add('is-live');

  // In the Christmas season the map is dressed with a garland, snow and music on request. See map-season.js.
  var today = new Date();
  if (atlas.dataset.season === 'christmas' && (today.getMonth() === 11 || (today.getMonth() === 0 && today.getDate() <= 6))) {
    import('./map-season.js?v=' + VERSION).then(function (season) { season.dress(atlas, stage, music); }).catch(function () { /* the map is fine undressed */ });
  }

  // 2. The land in 3D. If any step here is not possible, the drawn map simply stays.
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!document.createElement('canvas').getContext('webgl2')) return;     // no 3D in this browser, so fetch nothing more
  var small = Math.min(window.innerWidth, window.innerHeight) < 700;     // phones get lighter pictures and fewer trees
  // Fetches a picture. It is fetched as a file and unpacked in the background, because a browser
  // unpacks an ordinary image in the page's own time, which stops the map for a moment with every big
  // photograph. If that is not possible, or fails, it is fetched as an ordinary image, trying up to
  // three times, since a connection can drop.
  function picture(address) {
    function plainly() {
      return new Promise(function (resolve, reject) {
        var tries = 0;
        (function fetchIt() {
          var made = new Image();
          made.onload = function () { resolve(made); };
          made.onerror = function (problem) { if (++tries < 3) setTimeout(fetchIt, 500 * tries); else reject(problem); };
          made.src = address;
        })();
      });
    }
    if (!window.fetch || !window.createImageBitmap) return plainly();
    return fetch(address).then(function (answer) {
      if (!answer.ok) throw new Error('not found');
      return answer.blob();
    }).then(function (file) {
      return createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });      // its values as stored, as far as the browser allows
    }).catch(plainly);
  }
  // Reads a PNG picture that holds numbers, not colours: the fine heights of a close view. It is
  // unpacked here, not by the browser, because a browser may change a picture's values slightly on
  // the way to the page (some do it on purpose, so that a visitor cannot be told apart by them),
  // and one step of red is 25 metres of height. It reads only the kind tools/make-close.py writes:
  // 8 bits each of red, green and blue, not interlaced. Gives { width, height, data }, three bytes a point.
  function numbers(address) {
    return fetch(address).then(function (answer) {
      if (!answer.ok) throw new Error('not found');
      return answer.arrayBuffer();
    }).then(function (file) {
      var bytes = new Uint8Array(file), view = new DataView(file), at = 8, parts = [], width = 0, height = 0;
      while (at < bytes.length) {       // the file is a row of labelled pieces: the size comes first, then the packed rows
        var length = view.getUint32(at), kind = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
        if (kind === 'IHDR') {
          width = view.getUint32(at + 8); height = view.getUint32(at + 12);
          if (bytes[at + 16] !== 8 || bytes[at + 17] !== 2 || bytes[at + 20] !== 0) throw new Error('not a picture this can read');
        }
        if (kind === 'IDAT') parts.push(bytes.subarray(at + 8, at + 8 + length));
        at += length + 12;
      }
      return new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer().then(function (unpacked) {
        // Each row is stored as its difference from a guess made from the points beside and above it.
        var raw = new Uint8Array(unpacked), row = width * 3, data = new Uint8Array(row * height);
        for (var y = 0; y < height; y++) {
          var guessing = raw[y * (row + 1)], from = y * (row + 1) + 1, to = y * row;
          for (var x = 0; x < row; x++) {
            var left = x >= 3 ? data[to + x - 3] : 0, up = y ? data[to + x - row] : 0, corner = x >= 3 && y ? data[to + x - row - 3] : 0, guess = 0;
            if (guessing === 1) guess = left;
            else if (guessing === 2) guess = up;
            else if (guessing === 3) guess = (left + up) >> 1;
            else if (guessing === 4) { var p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner); guess = a <= b && a <= c ? left : b <= c ? up : corner; }
            data[to + x] = raw[from + x] + guess;
          }
        }
        return { width: width, height: height, data: data };
      });
    });
  }
  Promise.all([
    import('./vendor/three/three.module.js'), import('./map-air.js?v=' + VERSION),
    import('./map-data.js?v=' + VERSION), import('./map-life.js?v=' + VERSION),
    picture('images/map/heights.webp'), picture('images/map/cover.webp'), picture('images/map/land-' + (small ? 2048 : 4096) + '.webp')
  ]).then(function (got) {
    view = build(got[0], got[1].makeAir, got[2].default, got[3].makeLife, got[4], got[5], got[6]);
  }).catch(function (problem) {
    if (window.console) console.warn('The 3D map could not start, so the drawn map stays.', problem);
    view = null;
  });

  function build(THREE, makeAir, DATA, makeLife, heights, cover, landPhoto) {
    var KM_WIDE = DATA.km[0], KM_DEEP = DATA.km[1];
    var TALLER = 2.2;                 // hills are drawn this many times taller than life, so they read
    var canvas = document.createElement('canvas');
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });     // fails here if the browser has no 3D
    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(36, 1, 0.1, 9000);

    // Read the two data pictures. Heights: the grey is the square root of the height, white being DATA.top metres.
    var across = heights.naturalWidth || heights.width, down = heights.naturalHeight || heights.height;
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

    // The sky, the sun, haze, clouds and the film-style finish all live in map-air.js.
    var light = 0.5, lightGoal = 0.5;      // the time of day, from 0 (afternoon) through 0.5 (golden hour) to 1 (dusk), and where it is heading
    var air = makeAir(renderer, scene, camera, { small: small, wide: KM_WIDE, deep: KM_DEEP, time: light });
    var HAZE = air.haze;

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
      if (image.close) {
        // A picture unpacked in the background cannot be turned over on its way to the graphics card as
        // an ordinary image is, so it is laid on upside down instead. Once handed over, its memory is given back.
        made.flipY = false;
        made.repeat.y = -1; made.offset.y = 1;
        made.onUpdate = function () { image.close(); };
      }
      made.needsUpdate = true;
      return made;
    }
    // Handing a photograph to the graphics card takes a moment, so new ones join the map one at a
    // time, a few pictures apart, instead of several in the same picture.
    var jobs = [];
    function soon(job) { jobs.push(job); ask(); }
    // Where a sharp square of photograph is laid over the land (see further down), the land beneath is
    // left undrawn, so that the coarser land can never poke up through the square.
    var holes = [];
    for (i = 0; i < 16; i++) holes.push(new THREE.Vector4(2, 2, 2, 2));
    // A close view (see map-close.js) takes over a square of the map. Every photograph laid there gives
    // way to it: `cutBox` holds the square's west, north, east and south edges, in kilometres.
    var cutBox = { value: new THREE.Vector4(9e9, 9e9, 9e9, 9e9) };
    function cut(material, soft) {       // `soft` fades the photograph out across the square's rim instead of ending it sharply
      var before = material.onBeforeCompile;
      material.onBeforeCompile = function (program) {
        before(program);
        program.uniforms.uCut = cutBox;
        program.fragmentShader = 'uniform vec4 uCut;\n' + program.fragmentShader.replace('#include <alphatest_fragment>',
          '  { float inside = min(min(vCloudAt.x - uCut.x, uCut.z - vCloudAt.x), min(vCloudAt.z - uCut.y, uCut.w - vCloudAt.z));\n' +
          (soft ? '    diffuseColor.a *= 1.0 - smoothstep(0.004, 0.034, inside); if (inside > 0.034) discard; }\n' : '    if (inside > 0.030) discard; }\n') +
          '#include <alphatest_fragment>');
      };
      material.customProgramCacheKey = function () { return 'clouds-cut' + (soft ? '-soft' : ''); };
      return material;
    }
    var landPaint = air.shade(new THREE.MeshStandardMaterial({ map: photoOf(landPhoto), roughness: 1, metalness: 0 }));
    var cloudsOnLand = landPaint.onBeforeCompile;
    landPaint.onBeforeCompile = function (program) {
      cloudsOnLand(program);
      program.uniforms.uHoles = { value: holes };
      program.uniforms.uSpan = { value: new THREE.Vector2(KM_WIDE, KM_DEEP) };
      program.fragmentShader = 'uniform vec4 uHoles[16]; uniform vec2 uSpan;\n' + program.fragmentShader.replace('void main() {',
        'void main() {\n  vec2 onMap = vCloudAt.xz / uSpan + 0.5;\n  for (int n = 0; n < 16; n++) { vec4 hole = uHoles[n]; if (onMap.x > hole.x && onMap.x < hole.z && onMap.y > hole.y && onMap.y < hole.w) discard; }');
    };
    landPaint.customProgramCacheKey = function () { return 'land-with-holes'; };
    var land = new THREE.Mesh(sheet, landPaint);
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
    var water = new THREE.Mesh(sheetOf(small ? 200 : 280), cut(air.shade(new THREE.MeshPhysicalMaterial({     // water is flat, so a coarser sheet will do
      color: 0x1b3a46, roughness: 0.16, metalness: 0, envMapIntensity: 1.6, specularIntensity: 0.3,
      alphaMap: wet, transparent: true, depthWrite: false,
      normalMap: ripples, normalScale: new THREE.Vector2(0.045, 0.045),
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    })), false));       // a close view has its own water
    water.position.y = 0.02;          // just clear of the land, so the two never flicker against each other
    scene.add(water);

    // Roads, railways and rivers are ribbons that follow the land. Each widens with distance so it never thins to nothing.
    var ribbonPaint = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: { uPixel: { value: 0.001 }, uHaze: { value: HAZE }, uThick: { value: 0.004 }, uDay: { value: 1 }, uCut: cutBox },
      vertexShader:
        'attribute vec3 side; attribute float kind;\n' +
        'uniform float uPixel; varying float vKind; varying float vAcross; varying float vFar; varying vec2 vOn;\n' +
        'const float WIDE[8] = float[8](0.030, 0.024, 0.018, 0.012, 0.012, 0.022, 0.010, 0.034);\n' +     // kilometres, by kind
        'const float LEAST[8] = float[8](1.5, 1.4, 1.1, 0.8, 0.9, 1.1, 0.6, 3.0);\n' +                    // screen pixels, by kind
        'void main() {\n' +
        '  int k = int(kind);\n' +
        '  vFar = distance(cameraPosition, position);\n' +
        '  vec3 at = position + side * max(WIDE[k], vFar * uPixel * LEAST[k]) * 0.5;\n' +
        '  vKind = float(k); vAcross = (fract(kind) - 0.5) * 4.0; vOn = at.xz;\n' +
        '  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);\n' +
        '}',
      fragmentShader:
        'uniform vec3 uHaze; uniform float uThick; uniform float uDay; uniform vec4 uCut; varying float vKind; varying float vAcross; varying float vFar; varying vec2 vOn;\n' +
        'void main() {\n' +
        '  if (min(min(vOn.x - uCut.x, uCut.z - vOn.x), min(vOn.y - uCut.y, uCut.w - vOn.y)) > 0.03) discard;\n' +      // a close view draws its own roads
        '  vec3 paint = vec3(0.10, 0.20, 0.24); float strength = 0.38;\n' +                               // rivers and streams
        '  if (vKind > 6.5) { paint = vec3(1.9, 1.05, 0.22) * (1.0 - 0.35 * abs(vAcross)); strength = 0.96; }\n' +   // the driving route, in honey
        '  else if (vKind < 0.5) { paint = vec3(0.95, 0.82, 0.62); strength = 0.60; }\n' +                // parkways
        '  else if (vKind < 2.5) { paint = vec3(0.93, 0.90, 0.84); strength = vKind < 1.5 ? 0.55 : 0.42; }\n' +      // main roads
        '  else if (vKind < 3.5) { paint = vec3(0.90, 0.87, 0.80); strength = 0.20; }\n' +                // smaller roads
        '  else if (vKind < 4.5) { paint = vec3(0.05, 0.045, 0.04); strength = 0.55; }\n' +               // railways
        '  if (vKind < 6.5) paint *= uDay;\n' +                                                           // roads dim with the daylight; the route keeps its glow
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

    // The places. Each card in the list gives its position; each gets a pin over the map.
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
      var name = rows[index].firstChild.textContent;
      place.home = card.hasAttribute('data-home');
      place.close = card.dataset.close || '';       // the name of its close view, if it has one
      place.route = (DATA.routes || {})[plain(name)];
      place.pin = document.createElement('button');
      place.pin.type = 'button';
      place.pin.className = 'atlas__pin' + (place.home ? ' atlas__pin--home' : '');
      place.pin.tabIndex = -1;                 // keyboard users have the panel of places
      place.pin.setAttribute('aria-hidden', 'true');
      var label = place.pin.appendChild(document.createElement('span'));
      label.textContent = name;
      if (place.route) {             // the drive from the house: on the pin, and as a line in the card
        label.appendChild(document.createElement('small')).textContent = Math.round(place.route.miles) + ' mi';
        var drive = document.createElement('p');
        drive.className = 'places__drive';
        drive.textContent = 'About ' + Math.round(place.route.miles) + ' miles from the house, ' + place.route.minutes + ' minutes by car';
        var kindLine = card.querySelector('.places__kind');
        kindLine.parentNode.insertBefore(drive, kindLine.nextSibling);
        rows[index].appendChild(document.createElement('small')).textContent = Math.round(place.route.miles) + ' mi';
      }
      place.pin.addEventListener('click', function () { stopTour(); choose(index); });
      pins.appendChild(place.pin);
      place.top = place.y + 0.05;      // the pin's label floats a little above the ground
      return place;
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

    // Trees stand in the woods within a few kilometres of wherever the camera is looking, and are planted
    // afresh as it moves on. They are pictures of real trees (see map-trees.js), fetched the first time
    // the camera comes low enough to see them. Seen from afar, each stands for a clump, so it is drawn large.
    function chance(a, b) { var s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); }
    var SPACING = small ? 0.05 : 0.03, REACH = small ? 3.2 : 4.2;
    var MOST_TREES = Math.ceil(Math.PI * REACH * REACH / (SPACING * SPACING));
    var treeKit = null, treesAsked = null, farWood = null;
    function wantTrees() {            // fetches the trees once; the answer is the kit that makes woods
      if (treesAsked) return treesAsked;
      treesAsked = import('./map-trees.js?v=' + VERSION).then(function (got) {
        var sheets = {};
        return Promise.all(got.TREES.map(function (tree) {
          return Promise.all(['colour', 'facing'].map(function (kind) {
            return picture('images/map/trees/' + tree.name + '-' + kind + '.webp').then(function (image) { sheets[tree.name + '-' + kind] = image; });
          }));
        })).then(function () {
          treeKit = got.makeTrees(THREE, { pictures: sheets, shade: air.shade, small: small });
          return new Promise(function (done) {       // the trees' pictures go to the graphics card one at a time, then the woods join the map
            treeKit.sheets.forEach(function (sheet) { soon(function () { renderer.initTexture(sheet); }); });
            soon(function () {
              farWood = treeKit.wood(MOST_TREES, false);
              scene.add(farWood.group);
              done(treeKit);
            });
          });
        });
      });
      treesAsked.catch(function () { /* the map is fine without trees */ });
      return treesAsked;
    }
    // A soft dark patch on the ground beside each tree, on the side away from the sun.
    var shadeShape = new THREE.CircleGeometry(1, 8).rotateX(-Math.PI / 2);
    var treeShadows = new THREE.InstancedMesh(shadeShape, new THREE.MeshBasicMaterial({ color: 0x080b06, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MOST_TREES);
    var setting = new THREE.Object3D(), plantedAt = null, plantedLight = 0;
    treeShadows.count = 0;
    function plant(nearX, nearZ) {
      var shadowed = 0, sunWay = air.sunWay();
      farWood.begin();
      for (var cz = Math.floor((nearZ - REACH) / SPACING); cz <= (nearZ + REACH) / SPACING; cz++) {
        for (var cx = Math.floor((nearX - REACH) / SPACING); cx <= (nearX + REACH) / SPACING; cx++) {
          var tx = (cx + chance(cx, cz)) * SPACING, tz = (cz + chance(cz, cx)) * SPACING;
          if (Math.hypot(tx - nearX, tz - nearZ) > REACH || !isWoods(tx, tz) || (close && close.plants(tx, tz))) continue;
          var luck = chance(cx + 7, cz + 3), at = pixelAt(tx, tz), ground = lift(tx, tz);
          // Conifers grow on the high ground, with a few scattered through the woods below.
          var fir = heightAt(tx, tz) > 230 ? chance(cz + 11, cx) < 0.7 : chance(cz + 11, cx) < 0.1;
          var which = fir ? 4 + (luck > 0.5 ? 1 : 0) : luck < 0.6 ? 0 : 1, grown = SPACING * 1000 * (fir ? 1.25 : 1.0) * (0.9 + luck * 0.5);
          var lit = (colours[at] + colours[at + 1] + colours[at + 2]) / 765;        // the photograph beneath says how light the woods are here
          farWood.add(which, tx, ground, tz, grown, luck * 6.28, Math.min(Math.max(0.62 + lit * 1.5, 0.75), 1.2), chance(cx + 8, cz + 2) - 0.5);
          var crown = grown * 0.00042;
          setting.position.set(tx - sunWay[0] * crown * 1.3, ground + 0.016, tz - sunWay[1] * crown * 1.3);
          setting.scale.set(crown * 1.5, 1, crown * 1.5);
          setting.updateMatrix();
          treeShadows.setMatrixAt(shadowed++, setting.matrix);
        }
      }
      farWood.end();
      treeShadows.count = shadowed;
      treeShadows.instanceMatrix.needsUpdate = true;
      plantedAt = [nearX, nearZ];
      plantedLight = light;
    }
    treeShadows.frustumCulled = false;
    scene.add(treeShadows);

    // Life: cars on the roads, trains on the lines, boats on the Hudson and birds, all in map-life.js.
    // It is told where the roads and railways run, and where the middle of the river is.
    function pathOf(line) {
      var gx = line[1], gy = line[2], points = [[(gx / DATA.grid - 0.5) * KM_WIDE, (gy / DATA.grid - 0.5) * KM_DEEP]];
      for (var n = 3; n < line.length; n += 2) {
        gx += line[n]; gy += line[n + 1];
        points.push([(gx / DATA.grid - 0.5) * KM_WIDE, (gy / DATA.grid - 0.5) * KM_DEEP]);
      }
      return { kind: line[0], points: points };
    }
    // The middle of the Hudson, north to south: on each row of the data pictures, the centre of the
    // widest run of water close to where the river was on the row above.
    var river = [], riverAt = -1;
    for (var row = 2; row < down - 2; row += 6) {
      var widest = null, began = -1;
      for (var column = 0; column <= across; column++) {
        var isWet = column < across && (covering[(row * across + column) * 4] > 200 || metres[row * across + column] < 2.2);
        if (isWet && began < 0) began = column;
        if (!isWet && began >= 0) {
          var centre = (began + column - 1) / 2, breadth = column - began;
          if (breadth >= 4 && (riverAt < 0 || Math.abs(centre - riverAt) < 40) && (!widest || breadth > widest[1])) widest = [centre, breadth];
          began = -1;
        }
      }
      if (widest) {
        riverAt = widest[0];
        river.push([(widest[0] / (across - 1) - 0.5) * KM_WIDE, (row / (down - 1) - 0.5) * KM_DEEP]);
      }
    }
    var life = makeLife(THREE, {
      lift: lift, small: small, river: river,
      roads: DATA.lines.filter(function (line) { return line[0] < 3.5; }).map(pathOf),
      rails: DATA.lines.filter(function (line) { return line[0] === 4; }).map(pathOf)
    });
    scene.add(life.group);

    // Lamps: a scatter of warm lights at every town and place, which come on toward dusk.
    var lampSpots = [];
    function lamps(spot, count, spread) {
      for (var n = 0; n < count; n++) {
        var far = Math.pow(chance(spot.x + n, spot.z), 0.7) * spread, turn = chance(spot.z + n * 3, spot.x) * 6.28;
        var lx = spot.x + Math.cos(turn) * far, lz = spot.z + Math.sin(turn) * far;
        lampSpots.push(lx, lift(lx, lz) + 0.03, lz);
      }
    }
    names.forEach(function (name) { if (name.kind === 'town') lamps(name, /Kingston|Hudson|Catskill|Saugerties|New Paltz/.test(name.label.textContent) ? 150 : 60, 2.2); });
    places.forEach(function (place) { lamps(place, place.home ? 8 : 40, place.home ? 0.3 : 1.4); });
    var lampShape = new THREE.BufferGeometry();
    lampShape.setAttribute('position', new THREE.Float32BufferAttribute(lampSpots, 3));
    var glowDot = drawn(32, 32, function (out) {       // a soft round dot
      for (var n = 0; n < 32 * 32; n++) {
        var soft = Math.max(1 - Math.hypot(n % 32 - 15.5, Math.floor(n / 32) - 15.5) / 16, 0);
        out[n * 4] = out[n * 4 + 1] = out[n * 4 + 2] = 255; out[n * 4 + 3] = soft * soft * 255;
      }
    });
    var lampPaint = new THREE.PointsMaterial({ map: glowDot, size: 0.11, sizeAttenuation: true, transparent: true, depthWrite: false, opacity: 0 });
    lampPaint.color.setRGB(3.2, 1.9, 0.8);           // brighter than white, so the lamps shine a little
    var lampLights = new THREE.Points(lampShape, lampPaint);
    lampLights.frustumCulled = false;
    scene.add(lampLights);

    // Sharp photographs for the whole core of the map, cut into a grid of squares. The squares under and
    // around the camera are fetched and laid over the land as it roams, and the farthest are dropped.
    var CORE = DATA.sharp, laid = {}, LAID_MOST = small ? 4 : 12;
    function coreSquare(x, z) {            // which square of the grid a point falls in, or null outside the core
      var across = Math.floor((x / KM_WIDE + 0.5 - CORE.box[0]) / (CORE.box[2] - CORE.box[0]) * CORE.across);
      var down = Math.floor((z / KM_DEEP + 0.5 - CORE.box[1]) / (CORE.box[3] - CORE.box[1]) * CORE.down);
      return across < 0 || down < 0 || across >= CORE.across || down >= CORE.down ? null : [across, down];
    }
    function punch() {                     // tell the land which squares are laid, so it leaves those parts undrawn
      var keys = Object.keys(laid).filter(function (key) { return laid[key].mesh; });
      holes.forEach(function (hole, n) {
        if (n === 15) return;                // the last is kept for the close view
        var box = n < keys.length ? laid[keys[n]].box : null, inset = 0.0004;
        if (box) hole.set(box[0] + inset, box[1] + inset, box[2] - inset, box[3] - inset); else hole.set(2, 2, 2, 2);
      });
    }
    function lay(across, down) {
      var key = across + '-' + down;
      if (laid[key] || across < 0 || down < 0 || across >= CORE.across || down >= CORE.down) return;
      var u0 = CORE.box[0] + (CORE.box[2] - CORE.box[0]) * across / CORE.across, u1 = CORE.box[0] + (CORE.box[2] - CORE.box[0]) * (across + 1) / CORE.across;
      var v0 = CORE.box[1] + (CORE.box[3] - CORE.box[1]) * down / CORE.down, v1 = CORE.box[1] + (CORE.box[3] - CORE.box[1]) * (down + 1) / CORE.down;
      var square = laid[key] = { box: [u0, v0, u1, v1], x: ((u0 + u1) / 2 - 0.5) * KM_WIDE, z: ((v0 + v1) / 2 - 0.5) * KM_DEEP, mesh: null };
      picture('images/map/sharp-' + key + '-' + CORE.pixels + '.webp').then(function (image) { soon(function () {
        if (laid[key] !== square) return;                // dropped while it was on its way
        var STEPS = 64, points = [], normals = [], cover = [], joined = [];
        for (var row = 0; row <= STEPS; row++) {
          for (var column = 0; column <= STEPS; column++) {
            var x = ((u0 + (u1 - u0) * column / STEPS) - 0.5) * KM_WIDE, z = ((v0 + (v1 - v0) * row / STEPS) - 0.5) * KM_DEEP;
            var sx = (lift(x - 0.04, z) - lift(x + 0.04, z)) / 0.08, sz = (lift(x, z - 0.04) - lift(x, z + 0.04)) / 0.08, size = Math.hypot(sx, 1, sz);
            points.push(x, lift(x, z) + 0.008, z);
            normals.push(sx / size, 1 / size, sz / size);
            cover.push(column / STEPS, 1 - row / STEPS);
            if (row && column) {
              var corner = row * (STEPS + 1) + column;
              joined.push(corner - STEPS - 2, corner - 1, corner - STEPS - 1, corner - STEPS - 1, corner - 1, corner);
            }
          }
        }
        var shape = new THREE.BufferGeometry();
        shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
        shape.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
        shape.setAttribute('uv', new THREE.Float32BufferAttribute(cover, 2));
        shape.setIndex(joined);
        square.mesh = new THREE.Mesh(shape, cut(air.shade(new THREE.MeshStandardMaterial({ map: photoOf(image), roughness: 1, metalness: 0 })), false));
        square.mesh.receiveShadow = true;
        scene.add(square.mesh);
        punch();
        if (town) town.again();
        ask();
      }); }).catch(function () { delete laid[key]; });
    }
    function drop(key) {
      var square = laid[key];
      delete laid[key];
      if (!square.mesh) return;
      scene.remove(square.mesh);
      square.mesh.material.map.dispose(); square.mesh.material.dispose(); square.mesh.geometry.dispose();
      if (town) town.again();
    }
    function layAround(x, z) {
      var here = coreSquare(x, z);
      if (!here) return;
      for (var down = -1; down <= 1; down++) for (var across = -1; across <= 1; across++) lay(here[0] + across, here[1] + down);
      var keys = Object.keys(laid);
      while (keys.length > LAID_MOST) {      // too many: drop whichever is farthest from where the camera looks
        keys.sort(function (a, b) { return Math.hypot(laid[b].x - x, laid[b].z - z) - Math.hypot(laid[a].x - x, laid[a].z - z); });
        drop(keys.shift());
      }
      punch();
    }

    // The buildings of the core, in map-town.js, are fetched the first time the camera comes close.
    var town = null, townAsked = false;
    function raiseTown() {
      townAsked = true;
      Promise.all([import('./map-town.js?v=' + VERSION), import('./map-buildings.js?v=' + VERSION)]).then(function (got) {
        town = got[0].makeTown(THREE, { top: topAt, small: small, shade: air.shade, buildings: got[1].default,
          skip: function (x, z) { return close && close.holds(x, z, 0); } });
        return air.warm(town.group);
      }).then(function () {
        scene.add(town.group);
        ask();
      }).catch(function () { /* the map is fine without buildings */ });
    }

    // A sharper photograph around a place, laid over the land when the camera goes there.
    var fade = drawn(64, 64, function (out) {        // clear at the edges, so the square blends into the land around it
      for (var n = 0; n < 64 * 64; n++) {
        var fx = Math.min(n % 64, 63 - n % 64) / 9, fy = Math.min(Math.floor(n / 64), 63 - Math.floor(n / 64)) / 9;
        out[n * 4] = out[n * 4 + 1] = out[n * 4 + 2] = Math.min(1, fx, fy) * 255; out[n * 4 + 3] = 255;
      }
    });
    var squares = {}, loaded = [];
    function sharpen(place) {       // place: anything with an x and a z
      var square = DATA.patches.filter(function (patch) {
        var px = place.x / KM_WIDE + 0.5, pz = place.z / KM_DEEP + 0.5;
        return px > patch[1] && px < patch[3] && pz > patch[2] && pz < patch[4];
      })[0];
      if (!square || squares[square[0]]) return;
      squares[square[0]] = true;
      picture('images/map/near-' + square[0] + '-2048.webp').then(function (image) { soon(function () {
        var STEPS = 120, points = [], normals = [], lay = [], joined = [];
        for (var row = 0; row <= STEPS; row++) {
          for (var column = 0; column <= STEPS; column++) {
            var x = ((square[1] + (square[3] - square[1]) * column / STEPS) - 0.5) * KM_WIDE;
            var z = ((square[2] + (square[4] - square[2]) * row / STEPS) - 0.5) * KM_DEEP;
            var sx = (lift(x - 0.05, z) - lift(x + 0.05, z)) / 0.1, sz = (lift(x, z - 0.05) - lift(x, z + 0.05)) / 0.1, size = Math.hypot(sx, 1, sz);
            points.push(x, lift(x, z) + 0.016, z);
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
        var mesh = new THREE.Mesh(shape, cut(air.shade(new THREE.MeshStandardMaterial({
          map: photoOf(image), alphaMap: fade, transparent: true, depthWrite: false, roughness: 1, metalness: 0,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        })), true));
        mesh.receiveShadow = true;
        mesh.renderOrder = -1;                  // under the water and the roads
        scene.add(mesh);
        loaded.push([square[0], mesh, square]);
        if (town) town.again();
        if (loaded.length > (small ? 2 : 4)) {  // keep only the last few, to spare the device's memory (but never the one a close view stands in)
          var old = loaded.splice(close && loaded[0][0] === close.name ? 1 : 0, 1)[0];
          scene.remove(old[1]);
          old[1].material.map.dispose(); old[1].material.dispose(); old[1].geometry.dispose();
          squares[old[0]] = false;
        }
        ask();
      }); }).catch(function () { squares[square[0]] = false; });
    }

    // The height of whichever photograph is on show at a point: the buildings between the places stand on it.
    function topAt(x, z) {
      var px = x / KM_WIDE + 0.5, pz = z / KM_DEEP + 0.5;
      for (var n = 0; n < loaded.length; n++) {
        var square = loaded[n][2];
        if (px > square[1] && px < square[3] && pz > square[2] && pz < square[4]) return patchLift(square, x, z);
      }
      var here = coreSquare(x, z), sheet = here && laid[here[0] + '-' + here[1]];
      return lift(x, z) + (sheet && sheet.mesh ? 0.008 : 0);
    }
    // The height of the sharper photograph at a point, worked out the way its sheet is drawn (flat
    // triangles between its points), so that a close view can meet it exactly.
    function patchLift(square, x, z) {
      var STEPS = 120;
      var fc = Math.min(Math.max((x / KM_WIDE + 0.5 - square[1]) / (square[3] - square[1]) * STEPS, 0), STEPS - 0.0001);
      var fr = Math.min(Math.max((z / KM_DEEP + 0.5 - square[2]) / (square[4] - square[2]) * STEPS, 0), STEPS - 0.0001);
      var column = Math.floor(fc), row = Math.floor(fr), a = fc - column, b = fr - row;
      function node(c, r) {
        return lift(((square[1] + (square[3] - square[1]) * c / STEPS) - 0.5) * KM_WIDE, ((square[2] + (square[4] - square[2]) * r / STEPS) - 0.5) * KM_DEEP) + 0.016;
      }
      var tl = node(column, row), tr = node(column + 1, row), bl = node(column, row + 1), br = node(column + 1, row + 1);
      return a + b < 1 ? tl + (tr - tl) * a + (bl - tl) * b : br + (bl - br) * (1 - a) + (tr - br) * (1 - b);
    }
    // The close views: squares of land around some places, modelled like a game world. The code is in
    // map-close.js. A place's view is fetched, with its pictures, when the camera first comes near it,
    // and only one is kept at a time. Phones keep the photograph for now: this has not been tried on one.
    // So does a browser too old to unpack the heights (see numbers(), above).
    var close = null, closeComing = '', closeFailed = {}, closeShared = {};
    function raiseClose(name) {
      closeComing = name;
      Promise.all([import('./map-close.js?v=' + VERSION), import('./map-close-' + name + '.js?v=' + VERSION), wantTrees(), import('./map-houses.js?v=' + VERSION)]).then(function (got) {
        var kit = got[0], data = got[1].default, surfaces = closeShared.surfaces || {};
        var asks = [numbers('images/map/close/' + name + '-heights.png'), picture('images/map/close/' + name + '-ground.webp'), picture('images/map/close/' + name + '-tint.webp'), picture('images/map/close/' + name + '-woods.webp')];
        function also(key) { asks.push(picture('images/map/surface/' + key + '.webp').then(function (image) { surfaces[key] = image; })); }
        if (!closeShared.surfaces) kit.GROUND.concat(kit.WALLS).forEach(function (entry) { also(entry.name + '-detail'); also(entry.name + '-relief'); });
        return Promise.all(asks).then(function (pictures) {
          closeShared.surfaces = surfaces;
          var square = DATA.patches.filter(function (patch) { return patch[0] === name; })[0], centre = spotOf(data.lat, data.lon);
          return kit.makeClose(THREE, {
            renderer: renderer, data: data, trees: got[2], makeHouses: got[3].makeHouses, small: small, taller: TALLER, shade: air.shade, warm: air.warm, shown: air.redoShadows, shared: closeShared,
            pictures: { heights: pictures[0], ground: pictures[1], tint: pictures[2], woods: pictures[3], surfaces: surfaces },
            centre: { x: centre.x, z: centre.z }, lift: lift,
            // The wider photograph around the square: its west, north, east and south edges, in kilometres.
            around: [(square[1] - 0.5) * KM_WIDE, (square[2] - 0.5) * KM_DEEP, (square[3] - 0.5) * KM_WIDE, (square[4] - 0.5) * KM_DEEP],
            surface: function (x, z) { return patchLift(square, x, z); }
          }).then(function (made) {
            if (close) { scene.remove(close.group); close.dispose(); }       // the last place's view makes way
            close = made;
            close.name = name;
            closeComing = '';
            scene.add(close.group);
            // Everything laid on this square before now gives way to it.
            var reach = close.half / 1000;
            cutBox.value.set(centre.x - reach, centre.z - reach, centre.x + reach, centre.z + reach);
            holes[15].set((centre.x - reach + 0.03) / KM_WIDE + 0.5, (centre.z - reach + 0.03) / KM_DEEP + 0.5, (centre.x + reach - 0.03) / KM_WIDE + 0.5, (centre.z + reach - 0.03) / KM_DEEP + 0.5);
            plantedAt = null;
            if (town) town.again();
            sharpen(centre);
            // If the visitor is already at the place, bring the camera on down into it.
            if (chosen >= 0 && places[chosen].close === name && !byHand) {
              if (flight) { var then = flight.after; flight.after = function () { fly(closeTo(chosen), 2600, then); }; }
              else { var waiting = wait; fly(closeTo(chosen), 2600, waiting ? function () { wait = waiting; } : null); }
            }
            ask();
          });
        });
      }).catch(function (problem) {
        closeComing = '';
        closeFailed[name] = clock + 20000;       // try again in a while: one dropped file should not cost the visitor the view
        if (window.console) console.warn('The close view could not start, so the photograph stays.', problem);
      });
    }
    // Which close view the camera is near enough to want, if any.
    function closeWanted(at) {
      var best = '', nearest = 4;
      places.forEach(function (place) {
        var far = Math.hypot(at.x - place.x, at.z - place.z);
        if (place.close && far < nearest) { nearest = far; best = place.close; }
      });
      return best;
    }
    function groundAt(x, z) { return close && close.holds(x, z, 0) ? close.lift(x, z) : lift(x, z); }      // the height of whatever land is on show at a point

    // The tools in the corner: the whole map, the tour, the time of day, and nearer or farther.
    tool('whole', 'Show the whole map', function () { stopTour(); choose(-1); });
    var tourButton = tool('play', 'Play the tour', function () { if (touring) stopTour(); else startTour(); });
    var LIGHTS = [['afternoon', 0], ['golden hour', 0.5], ['dusk', 1]];
    function setLight(goal) {         // asks the time of day to move, and says the nearest moment on the button
      lightGoal = goal;
      sign(lightButton, 'light', 'Light: ' + LIGHTS[Math.round(goal * 2)][0] + '. Change the time of day');
    }
    var lightButton = tool('light', 'Light: golden hour. Change the time of day', function () {
      setLight(LIGHTS[(Math.round(lightGoal * 2) + 1) % LIGHTS.length][1]);
    });
    tool('nearer', 'Move closer', function () { takeOver(); zoom(0.7); });
    tool('farther', 'Move farther away', function () { takeOver(); zoom(1 / 0.7); });
    stage.insertBefore(pins, stage.firstChild);
    stage.insertBefore(canvas, stage.firstChild);
    var help = document.createElement('p');
    help.className = 'atlas__help';
    help.textContent = 'Drag to move across the land. Hold Shift and drag to turn, or use two fingers. Pinch or use + and \u2212 to zoom. Double-click to fly somewhere.';
    atlas.insertBefore(help, atlas.querySelector('.atlas__credit'));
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
      if (close && place.close === close.name) return { x: place.x, y: close.lift(place.x, place.z), z: place.z, far: 0.62, tilt: 0.36, turn: 1.57 + (index % 3 - 1) * 0.42 };      // right down into the modelled land
      return { x: place.x, y: place.y, z: place.z, far: place.home ? 5.4 : 4.4, tilt: place.home ? 0.32 : 0.27, turn: 1.57 + (index % 3 - 1) * 0.42 };
    }
    var rig = wholeMap();
    var flight = null;                // a move in progress: from, to, how long, and what to do after
    var wait = null;                  // a pause in progress: how long is left, and what to do after
    var route = null;                 // the driving route on show, and how much of it is drawn so far
    var touring = false, started = false, onScreen = false, asked = 0, before = 0, clock = 0;
    var sharp = 1, pace = 16, counted = 0;     // how sharp the picture is drawn, and how many milliseconds each one has been taking
    var calmUntil = 0, patience = 6000, sharpenedAt = -1e9;      // when the picture may next be made sharper, and how long that wait is
    var byHand = false;               // has the visitor turned or zoomed the map themselves since the last flight?
    var spot = new THREE.Vector3();

    function draw() {
      var eyeX = rig.x + rig.far * Math.cos(rig.tilt) * Math.sin(rig.turn), eyeZ = rig.z + rig.far * Math.cos(rig.tilt) * Math.cos(rig.turn);
      camera.position.set(eyeX, Math.max(rig.y + rig.far * Math.sin(rig.tilt), groundAt(eyeX, eyeZ) + Math.min(0.25, rig.far * 0.05 + 0.03)), eyeZ);     // never under the ground, nor down among the treetops
      camera.lookAt(rig.x, rig.y, rig.z);
      camera.near = Math.min(0.1, Math.max(rig.far * 0.04, 0.002));      // close views need the near things drawn too
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      // The close view is fetched on the way down to its place, and takes over the picture once the camera is in it.
      // While the camera is flying somewhere, it is where it will land that counts, so a place passed on the way is left alone.
      var bound = flight ? flight.to : rig;
      if (!small && window.DecompressionStream && !closeComing && bound.far < 5.8) {       // near enough to mean it: the opening flight over the river ends higher than this
        var wanted = closeWanted(bound);
        if (wanted && !(closeFailed[wanted] > clock) && !(close && close.name === wanted)) raiseClose(wanted);
      }
      var inClose = !!close && rig.far < 2.4 && close.holds(rig.x, rig.z, 0);
      if (close) { close.update(clock / 1000, camera.position); close.setDusk(air.dusk()); }
      air.gatherShadows(inClose ? { x: rig.x, y: rig.y, z: rig.z, span: Math.max(rig.far * 1.4, 0.3) } : null);
      life.group.visible = !inClose;        // the map's big cars and boats belong to the far views
      // The air is hazier when the camera is low and close, and clearer from high above.
      scene.fog.density = ribbonPaint.uniforms.uThick.value = 0.26 / (rig.far * 1.7 + 40);
      ribbonPaint.uniforms.uPixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / high;
      ribbonPaint.uniforms.uDay.value = 1 - air.dusk() * 0.72;
      if (rig.far < 30 && !treesAsked) wantTrees();
      treeShadows.visible = rig.far < 30 && !!farWood;
      if (farWood) farWood.group.visible = rig.far < 30;
      treeShadows.material.opacity = 0.3 * (1 - air.dusk() * 0.7);
      if (rig.far < 14) { sharpen(rig); layAround(rig.x, rig.z); }
      if (rig.far < 16 && !townAsked) raiseTown();
      if (town) { town.update(rig); town.setDusk(air.dusk()); }
      // Trees are planted again when the camera has moved on, or the sun has moved enough to shift their shadows.
      if (farWood && rig.far < 30 && (!plantedAt || Math.hypot(rig.x - plantedAt[0], rig.z - plantedAt[1]) > 0.8 || Math.abs(light - plantedLight) > 0.07)) plant(rig.x, rig.z);
      // Lamps glow toward dusk, bright enough to shine a little.
      lampPaint.opacity = Math.min(Math.max((air.dusk() - 0.2) * 1.6, 0), 1);
      lampLights.visible = lampPaint.opacity > 0 && !inClose;
      // From high above the table is dark, like a room. From low down it turns to far-off land, so the horizon reads.
      table.material.color.lerpColors(FAR_LAND, ROOM, Math.min(Math.max((rig.far - 12) / 40, 0), 1));
      air.render(clock / 1000, rig.far, scene.fog.density);

      // Move each pin and each name to where it now sits on the screen.
      function onScreenAt(point) {
        spot.set(point.x, point.y, point.z).applyMatrix4(camera.matrixWorldInverse);
        var depth = -spot.z;
        spot.applyMatrix4(camera.projectionMatrix);
        return [(spot.x + 1) / 2 * wide, (1 - spot.y) / 2 * high, depth];
      }
      var shown = [];
      places.forEach(function (place, index) {
        var top = inClose && place.close === close.name ? close.lift(place.x, place.z) + 0.04 : place.top;      // in the close view the label sits just over the roofs
        var at = onScreenAt({ x: place.x, y: top, z: place.z }), sx = at[0], sy = at[1];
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
        // It must fit inside the stage, clear of the tools down the right-hand side.
        var inView = at[2] > 0 && at[0] > 95 && at[0] < wide - 95 && at[1] > 14 && at[1] < high - 14 && at[2] < reach && !(at[0] > wide - 140 && at[1] < 400);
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
    function moving() { return true; }     // clouds drift and traffic moves, so the picture is redrawn for as long as the map is in view
    function frame(now) {
      asked = 0;
      if (!onScreen || document.hidden) { before = 0; return; }      // paused until the map is back in view
      // A fast screen asks for 120 pictures a second or more, which the map cannot always keep up with, and
      // an uneven 90 looks worse than an even 60. So a picture is drawn only when 12 thousandths of a second
      // have passed since the last: every one on an ordinary screen, every second one on a fast screen.
      if (before && now - before < 12) { ask(); return; }
      var gap = now - (before || now), passed = Math.min(gap, 60);
      before = now;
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
      } else if (rig.far < closest()) {
        rig.far += (closest() - rig.far) * Math.min(passed / 400, 1);      // ease back to where the photograph is still sharp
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
      if (jobs.length && counted % 3 === 0) jobs.shift()();
      life.update(clock / 1000, rig);
      life.setDusk(air.dusk());
      // If pictures are coming slower than about 50 a second, draw them a little less sharp, and sharper
      // again once they come easily. A long gap is the browser resting the page, or something being fetched: it says nothing.
      if (gap < 100) pace = pace * 0.9 + gap * 0.1;
      if (++counted % 30 === 0) {
        var most = sharpest(), better = sharp;
        if (pace > 20) {
          better = Math.max(sharp * 0.88, Math.min(most, 0.8));
          if (clock - sharpenedAt < 5000) patience = Math.min(patience * 2, 120000);      // it had just been made sharper and could not keep up: wait longer before trying that again
          calmUntil = clock + patience;
        } else if (pace < 18 && clock > calmUntil) {
          better = Math.min(sharp * 1.1, most);
          if (better !== sharp) sharpenedAt = clock;
          calmUntil = clock + 2500;
        }
        if (better !== sharp) { sharp = better; air.resize(wide, high, sharp); }
      }
      // The time of day eases toward where it has been asked to go.
      if (light !== lightGoal) {
        light += Math.sign(lightGoal - light) * Math.min(Math.abs(lightGoal - light), passed / 9000);
        air.setTime(light);
      }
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
        setLight(0.5);
        return;
      }
      choose(index);
      setLight(0.08 + 0.92 * index / (places.length - 1));       // the tour runs from afternoon to dusk
      flight.after = function () { wait = { left: 4800, after: function () { tourStep(index + 1); } }; };
    }
    function startTour() {
      touring = true;
      sign(tourButton, 'pause', 'Pause the tour');
      tourStep(chosen + 1);
    }
    function stopTour() {
      touring = false;
      wait = null;
      sign(tourButton, 'play', 'Play the tour');
    }

    // Roaming by hand, like a game. With a mouse: drag to slide across the land, hold Shift (or use the
    // right button) and drag to turn and tilt, double-click to fly somewhere. With fingers: one finger
    // sideways turns the map, two fingers slide, pinch and twist it. Keys work too once the map is clicked.
    // An up-and-down swipe with one finger still scrolls the page (see touch-action in styles.css).
    function takeOver() { stopTour(); flight = null; wait = null; byHand = true; }
    function sharpAt(x, z) {           // is there a sharp photograph for the land under this point?
      return DATA.patches.some(function (square) {
        var px = x / KM_WIDE + 0.5, pz = z / KM_DEEP + 0.5;
        return px > square[1] && px < square[3] && pz > square[2] && pz < square[4];
      });
    }
    function closestAt(x, z) {         // how near the camera may come: right in where the land is modelled, and elsewhere only until the photograph goes soft
      return close && close.holds(x, z, 90) ? 0.13 : sharpAt(x, z) ? 3 : coreSquare(x, z) ? 3.6 : 6.5;
    }
    function closest() { return closestAt(rig.x, rig.z); }
    function zoom(by) {
      rig.far = Math.min(Math.max(rig.far * by, closest()), wholeMap().far * 1.15);
      ask();
    }
    function slide(dx, dy) {           // move the view across the land by so many screen pixels
      var perPixel = rig.far * 2 * Math.tan(camera.fov * Math.PI / 360) / high;
      var sin = Math.sin(rig.turn), cos = Math.cos(rig.turn), flat = Math.max(Math.sin(rig.tilt), 0.3);
      rig.x = Math.min(Math.max(rig.x + (-cos * dx - sin * dy / flat) * perPixel, -KM_WIDE / 2), KM_WIDE / 2);
      rig.z = Math.min(Math.max(rig.z + (sin * dx - cos * dy / flat) * perPixel, -KM_DEEP / 2), KM_DEEP / 2);
      rig.y = groundAt(rig.x, rig.z);
      if (chosen >= 0 && Math.hypot(rig.x - places[chosen].x, rig.z - places[chosen].z) > 3) letGo();
    }
    function swing(dx, dy) {
      rig.turn -= dx * 0.006;
      rig.tilt = Math.min(Math.max(rig.tilt + dy * 0.005, 0.1), 1.4);
    }
    function letGo() {                 // the visitor has wandered off from the chosen place
      chosen = -1;
      cards.forEach(function (card) { card.classList.remove('is-active'); });
      rows.forEach(function (row) { row.setAttribute('aria-expanded', 'false'); });
      showRoute(-1);
    }
    function groundUnder(clientX, clientY) {      // the point on the land under a point on the screen
      var box = canvas.getBoundingClientRect();
      spot.set((clientX - box.left) / box.width * 2 - 1, 1 - (clientY - box.top) / box.height * 2, 0.5).unproject(camera).sub(camera.position).normalize();
      for (var along = 0.01; along < rig.far * 6 + 20; along += Math.max(along * 0.02, 0.003)) {
        var x = camera.position.x + spot.x * along, y = camera.position.y + spot.y * along, z = camera.position.z + spot.z * along;
        if (y <= groundAt(x, z)) return Math.abs(x) < KM_WIDE / 2 && Math.abs(z) < KM_DEEP / 2 ? { x: x, z: z } : null;
      }
      return null;
    }
    var fingers = {}, spread = 0, twist = 0, middle = null;
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'A 3D map of the area. Drag to move across it, hold Shift and drag to turn, and use the plus and minus keys to zoom.');
    canvas.addEventListener('contextmenu', function (event) { event.preventDefault(); });
    canvas.addEventListener('pointerdown', function (event) {
      try { canvas.setPointerCapture(event.pointerId); } catch (unsupported) { /* the drag still works while the pointer stays over the map */ }
      fingers[event.pointerId] = [event.clientX, event.clientY];
      spread = 0; middle = null;
      takeOver();
    });
    canvas.addEventListener('pointermove', function (event) {
      var was = fingers[event.pointerId];
      if (!was) return;
      fingers[event.pointerId] = [event.clientX, event.clientY];
      var down = Object.keys(fingers).map(function (id) { return fingers[id]; });
      if (down.length === 1) {
        var dx = event.clientX - was[0], dy = event.clientY - was[1];
        if (event.pointerType === 'touch' || event.shiftKey || event.buttons === 2) swing(dx, dy); else slide(dx, dy);
      } else if (down.length === 2) {
        var gap = Math.hypot(down[0][0] - down[1][0], down[0][1] - down[1][1]);
        var angle = Math.atan2(down[1][1] - down[0][1], down[1][0] - down[0][0]);
        var centre = [(down[0][0] + down[1][0]) / 2, (down[0][1] + down[1][1]) / 2];
        if (middle) {
          zoom(spread / gap);
          rig.turn -= Math.atan2(Math.sin(angle - twist), Math.cos(angle - twist));
          slide(centre[0] - middle[0], centre[1] - middle[1]);
        }
        spread = gap; twist = angle; middle = centre;
      }
      ask();
    });
    ['pointerup', 'pointercancel'].forEach(function (name) {
      canvas.addEventListener(name, function (event) { delete fingers[event.pointerId]; spread = 0; middle = null; });
    });
    canvas.addEventListener('wheel', function (event) {     // a pinch on a trackpad, or the wheel with Ctrl held
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      takeOver();
      zoom(Math.exp(event.deltaY * 0.01));
    }, { passive: false });
    canvas.addEventListener('dblclick', function (event) {
      var to = groundUnder(event.clientX, event.clientY);
      if (!to) return;
      takeOver();
      letGo();
      fly({ x: to.x, y: groundAt(to.x, to.z), z: to.z, far: Math.max(rig.far * 0.5, Math.min(closestAt(to.x, to.z), 6.5)), tilt: Math.min(rig.tilt, 0.5), turn: rig.turn }, 1600, null);
      byHand = true;
    });
    canvas.addEventListener('keydown', function (event) {
      var step = high * 0.12, done = true;
      if (event.key === 'ArrowLeft' || event.key === 'a') slide(step, 0);
      else if (event.key === 'ArrowRight' || event.key === 'd') slide(-step, 0);
      else if (event.key === 'ArrowUp' || event.key === 'w') slide(0, step);
      else if (event.key === 'ArrowDown' || event.key === 's') slide(0, -step);
      else if (event.key === 'q') swing(25, 0);
      else if (event.key === 'e') swing(-25, 0);
      else if (event.key === 'r') swing(0, 16);
      else if (event.key === 'f') swing(0, -16);
      else if (event.key === '+' || event.key === '=') zoom(0.8);
      else if (event.key === '-') zoom(1.25);
      else done = false;
      if (!done) return;
      event.preventDefault();
      takeOver();
      ask();
    });

    function sharpest() { return Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2); }
    function resize() {
      wide = stage.clientWidth; high = stage.clientHeight;
      // As sharp as the screen, but a big map starts a little softer (about 2.6 million points) and is made sharper if the device keeps up.
      sharp = Math.min(sharpest(), Math.max(Math.sqrt(2600000 / Math.max(wide * high, 1)), Math.min(sharpest(), 1)));
      air.resize(wide, high, sharp);
      camera.aspect = wide / high;
      // While the panel lies over the left of the map, the view is centred on what is left uncovered.
      var covered = wide > 820 && !atlas.classList.contains('is-folded') ? Math.min(300, wide * 0.34) / 2 + 10 : 0;
      camera.setViewOffset(wide, high, -covered, 0, wide, high);
      camera.updateProjectionMatrix();
      if (chosen < 0 && !flight && !byHand) rig = wholeMap();
      before = 0;
      ask();
    }
    new ResizeObserver(resize).observe(stage);
    resize();
    air.redoShadows();

    var river = places.filter(function (place) { return place.x < -5 && Math.abs(place.z) < 6; })[0] || places[0];      // the place on the river: Rhinecliff
    function overRiver() { return { x: river.x, y: river.y, z: river.z, far: 6.5, tilt: 0.16, turn: 1.45 }; }
    // Getting ready out of sight. The first time a browser uses each of the map's drawing programs it stops
    // to prepare it, and the page freezes meanwhile: several seconds in all on a first visit. So before the
    // map is first seen, the programs are handed over to be prepared, and after a pause the map is drawn
    // unseen: first as it will open, over the river, then at the tour's first stop, which fetches and builds
    // that place's close view. Whatever is not ready when the visitor arrives is prepared then.
    var warmed = 0;
    function warm() {
      if (started || document.hidden) return;
      rig = warmed < 8 ? overRiver() : closeTo(0);
      if (jobs.length) jobs.shift()();
      draw();
      if (++warmed < 60) setTimeout(warm, 200);
    }
    air.warm(scene);
    setTimeout(warm, 1500);

    // The first time the map scrolls into view: start low over the Hudson, facing the Catskills, and rise.
    new IntersectionObserver(function (entries) {
      onScreen = entries[0].isIntersecting;
      if (!onScreen) return;
      before = 0;
      if (!started) {
        started = true;
        sharpen(river);
        rig = overRiver();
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
      refit: resize,
      flyTo: function (index) {
        showRoute(index);
        if (index >= 0) sharpen(places[index]);
        fly(index < 0 ? wholeMap() : closeTo(index), index < 0 ? 2400 : 2800, null);
      }
    };
  }
})();
