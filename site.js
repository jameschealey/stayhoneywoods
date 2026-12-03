// The site's main script. It loads nothing from outside and sends nothing. It does eight things:
//   1. Smooth scrolling for links that point to a place on this page.
//   2. The full-screen menu on phones and tablets.
//   3. The full-screen photo viewer, for the gallery and the other photos on the page.
//   4. Easing things in as you scroll to them.
//   5. Inside: on wide screens, showing the photo for the room you choose.
//   6. Marking the navigation link for the section you are reading.
//   7. Fetching map.js, the site's other script, when you scroll near the map in "The area".
//   8. Sizing the booking form, which is a frame from OwnerRez, to fit what it shows.
(function () {
  // 1. Smooth scrolling, for the navigation and the back-to-top honey pot.
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var frame = null;

  function ease(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function jumpTo(y) {
    window.scrollTo({ top: y, left: 0, behavior: 'instant' });
  }

  function glideTo(target) {
    var start = window.scrollY;
    var distance = target - start;
    cancelAnimationFrame(frame);
    if (reduceMotion.matches || Math.abs(distance) < 2) {
      jumpTo(target);
      return;
    }
    var duration = Math.min(2200, Math.max(1000, Math.abs(distance) * 0.6));
    var began = null;
    function step(now) {
      if (began === null) began = now;
      var progress = Math.min(1, (now - began) / duration);
      jumpTo(start + distance * ease(progress));
      if (progress < 1) frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
  }

  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target.closest('a[href^="#"]');
    if (!link) return;

    var id = link.getAttribute('href').slice(1);
    var toTop = id === '' || id === 'top';
    var section = toTop ? null : document.getElementById(id);
    if (!toTop && !section) return;

    event.preventDefault();
    var header = document.querySelector('.site-header');
    var gap = header ? header.offsetHeight + 16 : 0;
    var y = section ? section.getBoundingClientRect().top + window.scrollY - gap : 0;
    var lowest = document.documentElement.scrollHeight - window.innerHeight;
    glideTo(Math.max(0, Math.min(y, lowest)));

    history.pushState(null, '', toTop ? location.pathname + location.search : '#' + id);
    if (section) {
      section.setAttribute('tabindex', '-1');
      section.focus({ preventScroll: true });
    }
  });

  // If the visitor scrolls by hand, let go.
  ['wheel', 'touchstart', 'keydown'].forEach(function (name) {
    window.addEventListener(name, function () { cancelAnimationFrame(frame); }, { passive: true });
  });

  // 2. The menu. The button stays hidden unless the browser can open it.
  var menu = document.getElementById('menu');
  var menuButton = document.querySelector('.menu-button');
  if (menu && menuButton && menu.showModal) {
    menuButton.hidden = false;
    menuButton.addEventListener('click', function () { menu.showModal(); });
    menu.addEventListener('click', function (event) {
      if (event.target.closest('a, .menu__close')) menu.close();
    });
  }

  // 3. The photo viewer. Every link in the gallery list is one photo.
  var viewer = document.getElementById('viewer');
  var photos = Array.prototype.slice.call(document.querySelectorAll('.gallery a'));
  var showAll = document.querySelector('.gallery__all');
  if (viewer && viewer.showModal && photos.length) {
    var big = viewer.querySelector('.viewer__photo');
    var count = viewer.querySelector('.viewer__count');
    var caption = viewer.querySelector('.viewer__text');
    var hero = document.querySelector('.hero__image');
    var current = 0;
    var touchX = null;

    // The list of sizes for one photo. It uses the smaller AVIF copies if the browser
    // chose one for the photo at the top of the page, and the WebP copies if not.
    function copies(index) {
      var small = photos[(index + photos.length) % photos.length].querySelector('img');
      var avif = small.parentNode.querySelector('source');
      var useAvif = avif && hero && /\.avif$/.test(hero.currentSrc);
      return (useAvif ? avif : small).getAttribute('srcset');
    }
    function show(index) {
      current = (index + photos.length) % photos.length;
      var small = photos[current].querySelector('img');
      big.classList.add('is-loading');
      big.srcset = copies(current);
      big.src = photos[current].getAttribute('href');
      big.alt = small.alt;
      count.textContent = (current + 1) + ' / ' + photos.length;
      caption.textContent = small.alt;
      // Fetch the photos either side now, so stepping to them is instant.
      [current + 1, current - 1].forEach(function (near) {
        var ahead = new Image();
        ahead.sizes = '100vw';
        ahead.srcset = copies(near);
      });
    }
    function open(index) {
      show(index);
      viewer.showModal();
    }

    big.addEventListener('load', function () { big.classList.remove('is-loading'); });
    photos.forEach(function (link, index) {
      link.addEventListener('click', function (event) {
        event.preventDefault();
        open(index);
      });
    });
    // The other photos on the page open the viewer too, at the same photo in the gallery list.
    var place = {};
    photos.forEach(function (link, index) { place[link.querySelector('img').getAttribute('src')] = index; });
    Array.prototype.forEach.call(document.querySelectorAll('.frame img, .band img'), function (photo) {
      var index = place[photo.getAttribute('src')];
      if (index === undefined) return;
      photo.classList.add('opens');
      photo.addEventListener('click', function () { open(index); });
    });
    if (showAll) {
      showAll.hidden = false;
      showAll.addEventListener('click', function () { open(0); });
    }
    viewer.querySelector('.viewer__close').addEventListener('click', function () { viewer.close(); });
    viewer.querySelector('.viewer__step--back').addEventListener('click', function () { show(current - 1); });
    viewer.querySelector('.viewer__step--on').addEventListener('click', function () { show(current + 1); });
    viewer.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowLeft') show(current - 1);
      if (event.key === 'ArrowRight') show(current + 1);
    });
    // Swipe left or right on a touch screen.
    viewer.addEventListener('touchstart', function (event) { touchX = event.touches[0].clientX; }, { passive: true });
    viewer.addEventListener('touchend', function (event) {
      if (touchX === null) return;
      var moved = event.changedTouches[0].clientX - touchX;
      touchX = null;
      if (Math.abs(moved) > 50) show(current + (moved < 0 ? 1 : -1));
    });
  }

  // 4. Ease things in as you scroll to them. Anything already on screen is left alone.
  if (!reduceMotion.matches && 'IntersectionObserver' in window) {
    var watcher = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.remove('reveal--wait');
        watcher.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    var pieces = document.querySelectorAll('.section h2, .statement, .split .frame, .card, .feature, .trio > *, .gallery li, .details > div');
    Array.prototype.forEach.call(pieces, function (piece) {
      piece.classList.add('reveal');
      if (piece.getBoundingClientRect().top > window.innerHeight) {
        piece.classList.add('reveal--wait');
        watcher.observe(piece);
      }
    });
  }

  // 5. Inside: on wide screens the five rooms share one large photo. Pointing at a room,
  //    tapping it or tabbing to it shows its photo. styles.css does the layout.
  var cards = document.querySelector('.cards');
  if (cards) {
    var rooms = Array.prototype.slice.call(cards.querySelectorAll('.card'));
    var choose = function (room) {
      rooms.forEach(function (other) { other.classList.toggle('is-active', other === room); });
    };
    cards.classList.add('cards--show');
    choose(rooms[0]);
    rooms.forEach(function (room) {
      room.querySelector('h3').tabIndex = 0;
      ['mouseover', 'focusin', 'click'].forEach(function (name) {
        room.addEventListener(name, function () { choose(room); });
      });
    });
  }

  // 6. The navigation marks the link for the section that is crossing the upper part of the screen.
  var navLinks = document.querySelectorAll('.site-nav a');
  if (navLinks.length && 'IntersectionObserver' in window) {
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var link = document.querySelector('.site-nav a[href="#' + entry.target.id + '"]');
        if (entry.isIntersecting) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      });
    }, { rootMargin: '-40% 0px -60% 0px' });
    Array.prototype.forEach.call(navLinks, function (link) {
      var section = document.getElementById(link.getAttribute('href').slice(1));
      if (section) spy.observe(section);
    });
  }

  // 7. The map in "The area" has its own file, so that visitors who never scroll that far
  //    never download it. It is fetched when the map is within about a screen of view.
  var atlas = document.getElementById('atlas');
  if (atlas && 'IntersectionObserver' in window) {
    var nearMap = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      nearMap.disconnect();
      var mapScript = document.createElement('script');
      mapScript.src = 'map.js?v=1';
      document.head.appendChild(mapScript);
    }, { rootMargin: '700px 0px' });
    nearMap.observe(atlas);
  }

  // 8. The booking form is a frame from OwnerRez. It sends this page two kinds of note: how tall
  //    it needs to be, and a request to move on to its booking page. A note is acted on only if
  //    it truly comes from that frame, and a move only if it leads to OwnerRez's own site.
  var bookingFrames = Array.prototype.slice.call(document.querySelectorAll('.booking__frame'));
  var liveAddress = 'https://stayhoneywoods.com/';
  if (bookingFrames.length) {
    // The part of the frame's address after the # is this page's address, which is where the frame
    // sends its notes. On a preview address that has to be swapped in, or the notes never arrive.
    // The "referrer" earlier in the address stays as the live site: OwnerRez refuses any other.
    var here = location.origin + location.pathname;
    if (here !== liveAddress) {
      bookingFrames.forEach(function (bookingFrame) {
        bookingFrame.src = bookingFrame.getAttribute('src').split('#')[0] + '#' + encodeURIComponent(here);
      });
    }
    window.addEventListener('message', function (event) {
      if (event.origin !== 'https://app.ownerrez.com') return;
      var sender = bookingFrames.filter(function (bookingFrame) { return bookingFrame.contentWindow === event.source; })[0];
      if (!sender) return;
      var note;
      try { note = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch (unreadable) { return; }
      if (!note) return;
      if (Number(note.height) > 0) {
        sender.style.height = Math.min(Number(note.height), 5000) + 'px';
        if (note.action === 'scrollTop') {
          var bar = document.querySelector('.site-header');
          glideTo(Math.max(0, sender.getBoundingClientRect().top + window.scrollY - (bar ? bar.offsetHeight + 16 : 0)));
        }
      } else if (typeof note.url === 'string') {
        var next;
        try { next = new URL(note.url); } catch (malformed) { return; }
        if (next.protocol === 'https:' && /(^|\.)ownerrez\.com$/.test(next.hostname)) window.location.assign(next.href);
      }
    });
  }
})();
