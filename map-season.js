// Christmas dressing for the map in "The area": an evergreen garland round the map with bows, lights,
// berries and snow, flakes falling across it, and carols played as a music box when a visitor asks.
// map.js fetches this file only from 1 December to 6 January, and only if index.html says
// data-season="christmas" on the map. To stop it for good, remove that from index.html.
// The carols are old enough to belong to everyone, and are played by the browser itself: there is
// no sound file. Music is off until the visitor turns it on.

const SVG = 'http://www.w3.org/2000/svg';
function chance(a, b) { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); }
function make(parent, kind, attributes) {
  const made = document.createElementNS(SVG, kind);
  Object.keys(attributes || {}).forEach(function (name) { made.setAttribute(name, attributes[name]); });
  parent.appendChild(made);
  return made;
}

// ---------- The garland ----------
// A red ribbon bow, drawn around a point.
function bow(parent, x, y, size) {
  const group = make(parent, 'g', { transform: 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') scale(' + size + ')', class: 'garland__bow' });
  make(group, 'path', { d: 'M-2 3C-9 15-13 27-18 38l7-2 2 7C-5 30-1 16 2 4zM2 3c7 12 11 24 16 35l-7-2-2 7C5 30 1 16-2 4z', class: 'garland__tail' });
  make(group, 'path', { d: 'M0 0C-9-16-33-18-31-3-30 9-11 7 0 0zM0 0C9-16 33-18 31-3 30 9 11 7 0 0z' });
  make(group, 'path', { d: 'M-4-4C-12-9-22-10-24-4M4-4c8-5 18-6 20 0', class: 'garland__fold' });
  make(group, 'circle', { r: 5.5, class: 'garland__knot' });
}
function garland(picture, wide, high, edge) {
  while (picture.firstChild) picture.removeChild(picture.firstChild);
  picture.setAttribute('viewBox', '0 0 ' + wide + ' ' + high);
  // The line the garland follows: swags along the top between hooks, then down each side.
  const hooks = Math.max(2, Math.round((wide - edge * 2) / 280)), span = (wide - edge * 2) / hooks, line = [];
  for (let x = edge; x <= wide - edge; x += 7) {
    const along = (x - edge) / span;
    line.push([x, edge + Math.sin((along - Math.floor(along)) * Math.PI) * 17, 'top']);
  }
  for (let y = edge + 7; y <= high - edge; y += 7) {
    line.push([edge + Math.sin(y / 55) * 4, y, 'side']);
    line.push([wide - edge + Math.sin(y / 47 + 2) * 4, y, 'side']);
  }
  // Needles, in four greens: each colour is one long path, so the page holds a handful of shapes, not thousands.
  const greens = ['#17341d', '#234a29', '#2f6034', '#467a45'], strokes = ['', '', '', ''];
  let snow = '';
  const berries = make(picture, 'g', { class: 'garland__berries' });
  line.forEach(function (point, n) {
    for (let needle = 0; needle < 9; needle++) {
      const turn = chance(n, needle) * Math.PI * 2, reach = 9 + chance(needle, n + 3) * 12;
      strokes[Math.floor(chance(n + 5, needle + 1) * 4)] += 'M' + point[0].toFixed(1) + ' ' + point[1].toFixed(1) + 'l' + (Math.cos(turn) * reach).toFixed(1) + ' ' + (Math.sin(turn) * reach * 0.8).toFixed(1);
    }
    // Snow lies on top of the garland along the top, and here and there down the sides.
    if (chance(n, 77) < (point[2] === 'top' ? 0.34 : 0.12)) {
      const breadth = 7 + chance(n, 5) * 8, sx = point[0] + (chance(n, 9) - 0.5) * 8, sy = point[1] - 7 - chance(n, 11) * 4;
      snow += 'M' + (sx - breadth).toFixed(1) + ' ' + sy.toFixed(1) + 'a' + breadth.toFixed(1) + ' ' + (breadth * 0.42).toFixed(1) + ' 0 1 0 ' + (breadth * 2).toFixed(1) + ' 0a' + breadth.toFixed(1) + ' ' + (breadth * 0.42).toFixed(1) + ' 0 1 0 ' + (-breadth * 2).toFixed(1) + ' 0';
    }
  });
  strokes.forEach(function (d, colour) { make(picture, 'path', { d: d, stroke: greens[colour], class: 'garland__needles' }); });
  // Berries, and three sets of fairy lights that twinkle in turn.
  const lights = [1, 2, 3].map(function (set) { return make(picture, 'g', { class: 'garland__lights garland__lights--' + set }); });
  line.forEach(function (point, n) {
    if (n % 9 === 4) {
      for (let berry = 0; berry < 3; berry++) make(berries, 'circle', { cx: (point[0] + (chance(n, berry) - 0.5) * 12).toFixed(1), cy: (point[1] + (chance(berry, n) - 0.5) * 10).toFixed(1), r: 3.1 });
    }
    if (n % 7 === 1) {
      const lx = point[0] + (chance(n, 21) - 0.5) * 10, ly = point[1] + (chance(n, 22) - 0.5) * 9, set = lights[n % 3];
      make(set, 'circle', { cx: lx.toFixed(1), cy: ly.toFixed(1), r: 7, class: 'garland__halo' });
      make(set, 'circle', { cx: lx.toFixed(1), cy: ly.toFixed(1), r: 2.8 });
    }
  });
  make(picture, 'path', { d: snow, class: 'garland__snow' });
  // A bauble hanging in the middle of each swag, gold and red in turn, and a bow at every hook.
  for (let hook = 0; hook <= hooks; hook++) {
    const x = edge + span * hook;
    if (hook < hooks) {
      const bx = x + span / 2, by = edge + 17;
      make(picture, 'path', { d: 'M' + bx.toFixed(1) + ' ' + by.toFixed(1) + 'v13', class: 'garland__thread' });
      make(picture, 'circle', { cx: bx.toFixed(1), cy: (by + 22).toFixed(1), r: 9, class: 'garland__bauble garland__bauble--' + (hook % 2 ? 'red' : 'gold') });
      make(picture, 'circle', { cx: (bx - 3).toFixed(1), cy: (by + 19).toFixed(1), r: 2.6, class: 'garland__shine' });
    }
    bow(picture, x, edge + 2, hook === 0 || hook === hooks ? 1.25 : 0.95);
  }
  // A drift of snow along the foot of the map.
  let drift = 'M' + edge + ' ' + (high - edge + 2);
  for (let x = edge; x < wide - edge; x += 46) drift += 'q23 ' + (-8 - chance(x, 3) * 9).toFixed(1) + ' 46 0';
  make(picture, 'path', { d: drift + 'v9H' + edge + 'z', class: 'garland__snow' });
}

// ---------- The music ----------
// Each carol: how fast it goes, then its notes as name and length in beats. A dash is a rest.
// The bass plays the first note named for each bar.
const CAROLS = [
  { name: 'Jingle Bells', pace: 132, bar: 4, sleigh: true,
    tune: 'E4 1 E4 1 E4 2 E4 1 E4 1 E4 2 E4 1 G4 1 C4 1.5 D4 .5 E4 4 F4 1 F4 1 F4 1.5 F4 .5 F4 1 E4 1 E4 1 E4 .5 E4 .5 E4 1 D4 1 D4 1 E4 1 D4 2 G4 2 ' +
          'E4 1 E4 1 E4 2 E4 1 E4 1 E4 2 E4 1 G4 1 C4 1.5 D4 .5 E4 4 F4 1 F4 1 F4 1.5 F4 .5 F4 1 E4 1 E4 1 E4 .5 E4 .5 G4 1 G4 1 F4 1 D4 1 C4 4',
    bass: 'C3 C3 C3 C3 F3 C3 D3 G3 C3 C3 C3 C3 F3 C3 G3 C3' },
  { name: 'Deck the Halls', pace: 124, bar: 4,
    tune: 'G4 1.5 F4 .5 E4 1 D4 1 C4 1 D4 1 E4 1 C4 1 D4 .5 E4 .5 F4 .5 D4 .5 E4 1.5 D4 .5 C4 1 B3 1 C4 2 ' +
          'G4 1.5 F4 .5 E4 1 D4 1 C4 1 D4 1 E4 1 C4 1 D4 .5 E4 .5 F4 .5 D4 .5 E4 1.5 D4 .5 C4 1 B3 1 C4 2 ' +
          'D4 1.5 E4 .5 F4 1 D4 1 E4 1.5 F4 .5 G4 1 D4 1 E4 .5 F#4 .5 G4 1 A4 .5 B4 .5 C5 1 B4 1 A4 1 G4 2 ' +
          'G4 1.5 F4 .5 E4 1 D4 1 C4 1 D4 1 E4 1 C4 1 A4 .5 A4 .5 A4 .5 A4 .5 G4 1.5 F4 .5 E4 1 D4 1 C4 2',
    bass: 'C3 C3 G3 C3 C3 C3 G3 C3 G3 C3 D3 G3 C3 C3 F3 C3' },
  { name: 'We Wish You a Merry Christmas', pace: 150, bar: 3, lead: 1,
    tune: 'G4 1 C5 1 C5 .5 D5 .5 C5 .5 B4 .5 A4 1 A4 1 A4 1 D5 1 D5 .5 E5 .5 D5 .5 C5 .5 B4 1 G4 1 G4 1 E5 1 E5 .5 F5 .5 E5 .5 D5 .5 C5 1 A4 1 G4 .5 G4 .5 A4 1 D5 1 B4 1 C5 2 - 1',
    bass: 'C3 F3 D3 G3 E3 A3 F3 C3' }
];
const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function pitch(name) {            // "F#4" to the number of beats per second of its sound
  const sharp = name[1] === '#', octave = Number(name[sharp ? 2 : 1]);
  return 440 * Math.pow(2, (STEPS[name[0]] + (sharp ? 1 : 0) + (octave - 4) * 12 - 9) / 12);
}
function musicBox() {
  let sound = null, room = null, out = null, timer = 0, carol = 0, at = 0, when = 0, beat = 0, notes = [];
  function chime(time, hertz, loud, ring) {          // one struck note: a clear tone with a bright edge that dies away
    [[1, 1], [2, 0.34], [3.01, 0.10]].forEach(function (part) {
      const tone = sound.createOscillator(), level = sound.createGain();
      tone.type = 'sine';
      tone.frequency.value = hertz * part[0];
      level.gain.setValueAtTime(0.0001, time);
      level.gain.exponentialRampToValueAtTime(loud * part[1], time + 0.012);
      level.gain.exponentialRampToValueAtTime(0.0001, time + ring / part[0]);
      tone.connect(level);
      level.connect(out);
      level.connect(room);
      tone.start(time);
      tone.stop(time + ring / part[0] + 0.05);
    });
  }
  function jingle(time) {                            // a soft shake of sleigh bells
    const length = Math.floor(sound.sampleRate * 0.09), hiss = sound.createBuffer(1, length, sound.sampleRate), data = hiss.getChannelData(0);
    for (let n = 0; n < length; n++) data[n] = (Math.random() * 2 - 1) * Math.pow(1 - n / length, 2);
    const shake = sound.createBufferSource(), bright = sound.createBiquadFilter(), level = sound.createGain();
    shake.buffer = hiss;
    bright.type = 'highpass';
    bright.frequency.value = 6500;
    level.gain.value = 0.05;
    shake.connect(bright); bright.connect(level); level.connect(out);
    shake.start(time);
  }
  function load(index) {
    const words = CAROLS[index].tune.trim().split(/\s+/);
    notes = [];
    for (let n = 0; n < words.length; n += 2) notes.push([words[n], Number(words[n + 1])]);
    at = 0;
    beat = -(CAROLS[index].lead || 0);                // a tune may start with notes before its first full bar
  }
  function line() {                                   // queue up the notes due in the next moment
    const song = CAROLS[carol], length = 60 / song.pace, bass = song.bass.split(' ');
    while (when < sound.currentTime + 0.5) {
      const note = notes[at];
      if (note[0] !== '-') chime(when, pitch(note[0]), 0.22, 1.5);
      // On the first beat of each bar the bass sounds; in a sleigh-ride tune the bells shake on every beat.
      for (let b = Math.ceil(beat - 1e-6); b < beat + note[1] - 1e-6; b++) {
        if (b < 0) continue;
        const time = when + (b - beat) * length;
        if (b % song.bar === 0) chime(time, pitch(bass[Math.floor(b / song.bar) % bass.length]), 0.16, 1.1);
        if (song.sleigh) jingle(time);
      }
      when += note[1] * length;
      beat += note[1];
      at++;
      if (at >= notes.length) {                       // the carol is over: a short pause, then the next one
        carol = (carol + 1) % CAROLS.length;
        load(carol);
        when += length * 3;
        break;
      }
    }
  }
  return {
    playing: function () { return timer !== 0; },
    start: function () {
      if (!sound) {
        sound = new (window.AudioContext || window.webkitAudioContext)();
        out = sound.createGain();
        out.gain.value = 0.5;
        out.connect(sound.destination);
        // A little echo, as of a room: a burst of hiss that dies away, which the browser smears each note with.
        const echo = sound.createConvolver(), length = Math.floor(sound.sampleRate * 1.6), hush = sound.createBuffer(2, length, sound.sampleRate);
        for (let side = 0; side < 2; side++) {
          const data = hush.getChannelData(side);
          for (let n = 0; n < length; n++) data[n] = (Math.random() * 2 - 1) * Math.pow(1 - n / length, 3);
        }
        echo.buffer = hush;
        room = sound.createGain();
        room.gain.value = 0.16;
        room.connect(echo);
        echo.connect(out);
        load(carol);
      }
      sound.resume();
      when = sound.currentTime + 0.15;
      timer = setInterval(line, 120);
      line();
    },
    stop: function () {
      clearInterval(timer);
      timer = 0;
      if (sound) sound.suspend();
    }
  };
}

// ---------- Putting it on the map ----------
// `tool` is map.js's own way of adding a button to the map's corner.
export function dress(atlas, stage, tool) {
  const frame = atlas.querySelector('.atlas__frame'), still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  atlas.classList.add('is-festive');
  const picture = document.createElementNS(SVG, 'svg');
  picture.setAttribute('class', 'atlas__garland');
  picture.setAttribute('aria-hidden', 'true');
  frame.appendChild(picture);
  const snow = document.createElement('div');
  snow.className = 'atlas__snow';
  snow.setAttribute('aria-hidden', 'true');
  if (!still) {
    for (let n = 0; n < 46; n++) {
      const flake = snow.appendChild(document.createElement('i')), size = 3 + chance(n, 1) * 4;
      flake.style.left = (chance(n, 2) * 100).toFixed(1) + '%';
      flake.style.width = flake.style.height = size.toFixed(1) + 'px';
      flake.style.opacity = (0.5 + chance(n, 3) * 0.45).toFixed(2);
      flake.style.animationDuration = (8 + chance(n, 4) * 9).toFixed(1) + 's';
      flake.style.animationDelay = (-chance(n, 5) * 17).toFixed(1) + 's';
      flake.style.setProperty('--sway', ((chance(n, 6) - 0.5) * 90).toFixed(0) + 'px');
    }
  }
  stage.appendChild(snow);
  function fit() {
    // The garland hangs a little outside the map, except on a phone where the map already runs edge to edge.
    const over = stage.offsetLeft < 0 || stage.offsetWidth >= document.documentElement.clientWidth - 2 ? 0 : 18, edge = over + 4;
    const wide = stage.offsetWidth + over * 2, high = stage.offsetHeight + over * 2;
    picture.style.left = (stage.offsetLeft - over) + 'px';
    picture.style.top = (stage.offsetTop - over) + 'px';
    picture.style.width = wide + 'px';
    picture.style.height = high + 'px';
    snow.style.setProperty('--fall', (stage.offsetHeight + 20) + 'px');
    garland(picture, wide, high, edge);
  }
  new ResizeObserver(fit).observe(stage);
  fit();

  const box = musicBox();
  const button = tool('music', 'Play Christmas music', function () {
    if (box.playing()) box.stop(); else box.start();
    button.setAttribute('aria-pressed', box.playing() ? 'true' : 'false');
    button.setAttribute('aria-label', box.playing() ? 'Stop the music' : 'Play Christmas music');
    button.title = button.getAttribute('aria-label');
  });
  button.setAttribute('aria-pressed', 'false');
  document.addEventListener('visibilitychange', function () {       // no music from a tab nobody is looking at
    if (document.hidden && box.playing()) button.click();
  });
}
