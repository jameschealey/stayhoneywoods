// Smooth scrolling for links that point to a place on this page,
// such as the navigation and the back-to-top honey pot.
// This is the only script on the site. It loads nothing and sends nothing.
(function () {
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
})();
