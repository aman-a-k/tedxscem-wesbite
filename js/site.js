// The page: normal scrolling text, with one drawing surface behind it that shows the 3D scene for the part on screen.
import { THREE, clamp, mix, smooth, relight } from './scenes.js';
import * as SCENES from './scenes.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, fine = matchMedia('(hover:hover) and (pointer:fine)').matches, BAR = 64;   // the drawing starts below the menu bar
const seen = new WeakMap(), css = (el, k, v) => { let m = seen.get(el); if (!m) seen.set(el, m = {}); if (m[k] !== v) el.style[k] = m[k] = v; };

/* ---- menu, countdown, copy ---- */
const menu = $('#menu'), nav = $('#nav');
const shut = () => { root.classList.remove('open'); menu.setAttribute('aria-expanded', false); menu.textContent = 'Menu'; };
menu.addEventListener('click', () => { const open = root.classList.toggle('open'); menu.setAttribute('aria-expanded', open); menu.textContent = open ? 'Close' : 'Menu'; });
nav.addEventListener('click', e => { if (e.target.closest('a')) shut(); });
addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });
// days left, counted from midnight to midnight in India wherever the visitor is. A page left open changes by itself at midnight
const today = () => Math.floor((Date.now() + 198e5) / 864e5), EVENT = Date.UTC(2027, 2, 13) / 864e5; let shownDay;
function count() {
  if (today() === shownDay) return; shownDay = today(); const days = EVENT - shownDay;
  $$('[data-days]').forEach(e => { e.textContent = days > 1 ? `${days} days to go` : days === 1 ? 'Tomorrow' : days === 0 ? 'Today' : ''; });
}
count(); setInterval(count, 3e4); document.addEventListener('visibilitychange', count); addEventListener('pageshow', count);
$$('[data-copy]').forEach(b => b.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy address'; }, 1800); } catch { b.textContent = b.dataset.copy; }
}));

/* ---- every other part of the page: things drop in, unfold and settle once, as they come into view ---- */
function split(h) {   // a heading becomes words that can move on their own. Screen readers still read it as one line
  if (h.matches('.sr') || h.querySelector('*')) return [];
  const words = h.textContent.trim().split(/ +/); h.textContent = '';
  return words.map((w, i) => { if (i) h.append(' '); const s = document.createElement('span'); s.className = 'w'; s.textContent = w; h.append(s); return s; });
}
function arrive() {
  const settle = m => { m.classList.remove('up', 'drop', 'fold', 'wipe', 'in'); m.style.animationDelay = ''; };
  const look = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) { look.unobserve(e.target); for (const m of e.target.moves) { m.classList.add('in'); m.addEventListener('animationend', x => { if (x.target === m) settle(m); }); } }
  }, { rootMargin: '9999px 0px -45px 0px' });
  const add = (el, list, kind, gap = 70) => {
    if (!list.length || el.getBoundingClientRect().top < innerHeight) return;
    list.forEach((m, i) => { m.classList.add(kind); m.style.animationDelay = `${Math.min(i * gap, 700)}ms`; });
    (el.moves ||= []).push(...list); look.observe(el);
  };
  $$('.text h2, main>section:not(.tall):not(.red) h2, .half h1, .half h2').filter(h => !h.closest('.person')).forEach(h => { if (h.getBoundingClientRect().top >= innerHeight) add(h, split(h), 'drop', 65); });
  $$('.faces li').forEach((e, i) => { add(e, $$('.shot', e), 'wipe'); add(e, $$('b', e), 'up'); [...(e.moves || [])].forEach(m => { m.style.animationDelay = `${i % 4 * 90}ms`; }); });
  $$('.person').forEach(e => { const [h] = $$('h2', e); add(e, $$('.shot', e), 'wipe'); if (e.getBoundingClientRect().top >= innerHeight) add(h, split(h), 'drop', 65); $$('div>p', e).forEach(q => add(q, [q], 'up')); });
  $$('.join').forEach(u => add(u, [...u.children], 'fold', 130));
  $$('.faq, .roll, .plain, .watch, .day, .half dl, .cols, tbody, footer nav, .legal .wrap').forEach(u => add(u, [...u.children].filter(c => !c.matches('.mark, h1')), 'up'));
  $$('.split>div:not(.faq), .half').forEach(u => $$(':scope>p, :scope>h3, :scope>a', u).forEach(e => add(e, [e], 'up')));
  $$('.address, .wide, .big, footer .logo, footer .wrap>p').forEach(e => add(e, [e], 'up'));
}
if (!still) { root.classList.add('moves'); arrive(); }

let gl;
if (!still) try { gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); } catch {}
if (gl) start(); else root.classList.remove('live', 'wait');

async function start() {
  root.classList.add('live');
  const cv = gl.domElement; cv.id = 'paper'; cv.setAttribute('aria-hidden', 'true'); document.body.prepend(cv);
  await Promise.all(['100px Dela', '600 40px Bric'].map(f => document.fonts.load(f))).catch(() => {});
  gl.outputColorSpace = THREE.LinearSRGBColorSpace; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.autoClear = false; gl.setClearColor(0, 1);
  let vw = 0, vh = 0, lv = 0, H = 1, q = fine ? 1.5 : 2, Y = scrollY, last = 0, slow = 0, warm = 0, on = false, shown = true, dry = false, waiting = true, goal = null, at = 0, pull = 0, soft = 13, rt;
  try { q = +sessionStorage.q || q; } catch {}
  const ptr = { x: 0, y: 0, sx: 0, sy: 0, on: 0 }, bar = $('#progress'), lean = { x: 0, y: 0 };
  const items = $$('[data-scene]').map(el => ({ el, s: SCENES[el.dataset.scene](el, gl), beats: [], from: (el.dataset.part || '0,1').split(',').map(Number) }));
  items.forEach(it => {
    $$('[data-who]', it.el).forEach((a, k) => { a.dataset.at = it.s.at(k).join(); });
    it.beats = $$('.beat', it.el).map(el => ({ el, o: +el.dataset.at.startsWith('0,'), v: 0, at: el.dataset.at.split(',').map(Number), calm: el.matches('.who'), bits: el.dataset.at.startsWith('0,') ? [] : el.matches('.who') ? [...el.children].filter(e => e.tagName !== 'IMG') : el.matches('.names') ? [...el.children] : $$('h2,h3', el).flatMap(split) }));
  });
  // the part of the screen that the words of a scene leave free
  function free(it, w, h) {
    const a = { x0: 12, x1: w - 12, y0: BAR + 12, y1: h - 12 }, side = $$('.who[data-who], .half', it.el); if (!side.length) return a;
    if (w < h * .9) a.y1 = Math.min(...side.map(e => e.offsetTop)) - 6;
    else { const l = side[0].offsetLeft, r = l + side[0].offsetWidth; if (l > w - r) a.x1 = l - 22; else a.x0 = r + 22; }
    return a;
  }

  // sizes are read only when something changes size, never while scrolling
  function measure() {
    const w = root.clientWidth, h = $('.stage')?.clientHeight || innerHeight; vw = w; vh = h; lv = Math.max(h, cv.clientHeight + BAR); H = root.scrollHeight;
    gl.setPixelRatio(Math.min(devicePixelRatio, q, Math.sqrt(2.6e6 / (w * lv))));   // a very large screen draws no more dots than a laptop
    gl.setSize(w, lv - BAR, false);
    items.forEach(it => { const b = it.el.getBoundingClientRect(); it.top = b.top + scrollY; it.h = b.height; it.s.cam.aspect = w / h; it.s.size(w, h, free(it, w, h)); it.stops = it.s.stop && $$('[data-who]', it.el).map((_, k) => it.top + it.s.stop(k) * (it.h - h)); });
    on = true;
  }

  // the scroll decides which words are on, and time moves them, so they are just as smooth after a quick scroll as after a slow one
  function words(it, p, dt) {
    const on = b => (b.at[0] <= 0 || p >= b.at[0]) && (b.at[1] >= 1 || p < b.at[1]), busy = it.beats.some(b => b.o > .02 && !on(b));
    for (const b of it.beats) {
      const { el, bits, calm, at: [a] } = b, show = on(b);
      if (!show) b.o = Math.max(0, b.o - dt / .24); else if (!busy || b.o > .02) { b.o = Math.min(1, b.o + dt / (bits.length ? .16 : .5)); b.v = Math.min(1, b.v + dt / .85); }
      if (b.o === 0) b.v = 0;
      const k = smooth(0, 1, b.o), up = show || p < a ? 1 : -1;
      css(el, 'opacity', k.toFixed(3)); css(el, 'visibility', k < .01 ? 'hidden' : 'visible');
      css(el, 'transform', k > .999 || (bits.length && show) ? 'none' : `translate3d(0,${((1 - k) * up * 26).toFixed(1)}px,0)`);
      // the words drop in one after another, and settle like the big letters
      if (bits.length && k > .01) for (let i = 0, n = bits.length; i < n; i++) { const q = clamp(b.v * 1.7 - i / n * .7), e = 1 - (1 - q) ** 3; css(bits[i], 'opacity', Math.min(1, q * 2).toFixed(2)); css(bits[i], 'transform', q >= 1 ? 'none' : calm ? `translate3d(0,${((1 - e) * 24).toFixed(1)}px,0)` : `translate3d(0,${((1 - e) * -38).toFixed(1)}px,0) rotate(${((1 - e) * (i % 2 ? 7 : -7)).toFixed(2)}deg)`); }
    }
  }

  function draw(t, dt) {
    let first = true; const y = scrollY;
    for (const it of items) {
      const { s } = it, end = it.top + it.h - vh;
      const p = s.flow ? (Y + vh - it.top) / (it.h + vh) : clamp((Y - it.top) / Math.max(1, end - it.top));
      const off = s.flow ? 0 : y < it.top ? y - it.top : y > end ? y - end : 0;   // the scene arrives and leaves with its part of the page
      if (s.flow ? p <= 0 || p >= 1 : off <= -lv || off >= vh) continue;
      words(it, p, dt); s.words?.(p); if (dry && !s.loose) continue;
      s.frame(mix(it.from[0], it.from[1], p), t, dt, ptr); if (dry) continue; const R = gl.getPixelRatio();
      const [ox, oy] = s.offset ? s.offset() : [0, 0]; s.cam.setViewOffset(vw, vh, ox * vw, oy * vh + off + BAR, vw, lv - BAR);
      if (first) { gl.setScissorTest(false); gl.clear(); first = false; }
      s.view?.(ox * vw, off, R);
      // each look stays inside its own part of the page
      const lo = it.top - y, hi = it.top + it.h - y, a = Math.max(0, Math.floor(lo - BAR)), b = Math.min(lv - BAR, Math.ceil(hi - BAR)); if (b <= a) continue; gl.setScissorTest(true); gl.setScissor(0, lv - BAR - b, vw, b - a); gl.clearDepth();
      gl.render(s.scene, s.cam); shown = true;
    }
    gl.setScissorTest(false); if (first && shown && !dry) { gl.clear(); shown = false; }
    css(bar, 'transform', `scaleX(${clamp(y / Math.max(1, H - vh)).toFixed(4)})`);
  }

  function step(dt, now) {
    if (goal !== null) Y = at;   // the wheel is already eased, so the 3D follows it exactly
    else { Y = Math.abs(Y - scrollY) > vh * 2.5 ? scrollY : mix(Y, scrollY, 1 - Math.exp(-dt * 13)); if (Math.abs(Y - scrollY) < .05) Y = scrollY; }
    const k = 1 - Math.exp(-dt * 6), T = now / 1000;
    // without a mouse the view drifts slowly by itself, and leans with the phone, so the depth can be seen
    const tx = fine ? ptr.x * ptr.on : clamp(Math.sin(T * .55) * .7 + lean.x, -1.2, 1.2), ty = fine ? ptr.y * ptr.on : clamp(Math.sin(T * .4 + 1) * .5 + lean.y, -1, 1);
    ptr.sx = mix(ptr.sx, tx, k); ptr.sy = mix(ptr.sy, ty, k);
    draw(now / 1000, dt); if (waiting) { waiting = false; root.classList.remove('wait'); }
  }
  // each scene is drawn once, out of sight, soon after the page opens, so its first real frame does not stutter
  const soon = [], tiny = new THREE.WebGLRenderTarget(4, 4);
  function tick(now) {
    requestAnimationFrame(tick); if (document.hidden || !on) { last = 0; return; }
    const gap = last ? now - last : 16.7, dt = Math.min(.05, gap / 1000); last = now;
    if (goal !== null) {
      if (Math.abs(scrollY - at) > 3) goal = null;
      else {   // a soft spring: it starts gently, glides, and never overshoots
        const w = soft, x = at - goal, a = (pull + w * x) * dt, e = Math.exp(-w * dt); at = goal + (x + a) * e; pull = (pull - w * a) * e;
        const done = Math.abs(goal - at) < .3 && Math.abs(pull) < 8; if (done) at = goal; scrollTo({ top: at, behavior: 'instant' }); if (done) { step(dt, now); goal = null; pull = 0; return; }
      }
    }
    if (soon.length) { const { s, top, h } = soon.shift(); if (top > scrollY + lv || top + h < scrollY) { s.frame(0, now / 1000, .016, ptr); gl.setRenderTarget(tiny); gl.render(s.scene, s.cam); gl.setRenderTarget(null); } }
    step(dt, now);
    if (gap < 250) tune(gap, now);
  }

  // on a slow device, draw fewer dots rather than fewer frames. If that does not help, the device limits its own speed, so go back to sharp
  const best = q; let gaps = [], before = 0, tries = 0;
  function tune(gap, now) {
    if (++warm < 45 || soon.length || tries > 6) return; gaps.push(gap); if (gaps.length < 24) return;
    const mid = gaps.sort((a, b) => a - b)[12]; gaps = [];
    if (before && mid > before * .93 && ++slow === 2) { q = best; tries = 9; }
    else if (mid > 19.5 && q > .75) { before = mid; tries++; q = Math.max(.75, Math.min(q, gl.getPixelRatio()) * .82); }
    else { before = 0; return; }
    try { sessionStorage.q = q; } catch {} measure(); step(0, now);
  }

  /* ---- speakers: one scroll, one swipe or one key press always brings the next speaker ---- */
  const book = items.find(it => it.s.stop);
  let aim = null;   // the speaker we are at, or on the way to
  const inBook = y => book && y >= book.stops[0] - 2 && y <= book.stops.at(-1) + 2;
  const nextStop = (y, dir) => dir > 0 ? book.stops.find(s => s > y + 4) : book.stops.findLast(s => s < y - 4);
  function glide(y, w = 13) { if (goal === null) { at = scrollY; pull = 0; } goal = y; soft = w; }
  const turn = y => { aim = y; glide(y, 7.5); };

  // a trackpad keeps sending small scrolls after the fingers have left it. They fade away, so a new scroll is a pause, a change of direction, or a push that grows again
  const push = { at: 0, dir: 0, avg: 0, low: 0, sum: 0, same: 0, d: 0, ready: true, used: -1e4, out: 0 };
  const spend = now => { push.ready = false; push.sum = 0; push.used = now; push.low = push.avg; push.same = 0; };
  function scrolled(d, now) {   // true once for every scroll the visitor makes
    const a = Math.abs(d), dir = Math.sign(d), g = push;
    if (now - g.at > 170 || dir !== g.dir) { g.ready = true; g.sum = 0; g.avg = g.low = a; g.same = 0; }
    else { g.avg = mix(g.avg, a, .35); g.low = now - g.used < 550 ? g.avg : Math.min(g.low, g.avg); g.same = a === g.d && a >= 50 ? g.same + 1 : 0; if (now - g.used > 550 && (g.avg > g.low * 1.7 + 4 || g.same > 2 && now - g.used > 900)) g.ready = true; }
    g.at = now; g.dir = dir; g.d = a; if (!g.ready) return false;
    g.sum += a; if (g.sum < 6 || now - g.used < 320) return false; spend(now); return true;
  }

  if (fine) {
    addEventListener('wheel', e => {
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY || root.classList.contains('open')) return;
      e.preventDefault(); const d = clamp(e.deltaY * (e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? vh : 1), -vh, vh), dir = Math.sign(d), y = goal ?? scrollY, fresh = scrolled(d, e.timeStamp);
      let to = y + d;
      if (inBook(y)) {
        const next = nextStop(y, dir);
        if (next !== undefined) { push.out = 0; if (fresh) turn(next); return; }
        if (push.out !== dir) { if (!fresh) return; push.out = dir; }   // leaving after the first or the last speaker takes a new scroll too
      } else if (book) {
        const a = book.stops[0], z = book.stops.at(-1);
        if (dir > 0 ? y < a && to > a : y > z && to < z) { push.out = 0; spend(e.timeStamp); return turn(dir > 0 ? a : z); }   // a long scroll stops at the first speaker instead of rushing past
      }
      aim = null; glide(clamp(to, 0, H - vh), Math.abs(d) >= 50 && Number.isInteger(d) ? 10 : 14);   // wheel steps are rounded off more than a trackpad, which is smooth already
    }, { passive: false });
    addEventListener('pointermove', e => { ptr.x = e.clientX / vw * 2 - 1; ptr.y = 1 - e.clientY / vh * 2; ptr.on = 1; }, { passive: true });
    document.addEventListener('pointerleave', () => { ptr.on = 0; });
  } else {
    // a touch pushes the letters, and the view leans with the phone where the browser allows it
    addEventListener('pointerdown', e => { ptr.x = e.clientX / vw * 2 - 1; ptr.y = 1 - e.clientY / vh * 2; ptr.on = 1; }, { passive: true });
    ['pointerup', 'pointercancel'].forEach(k => addEventListener(k, () => { ptr.on = 0; }, { passive: true }));
    let rest = null; addEventListener('deviceorientation', e => {
      if (e.gamma === null) return; const [x, y] = Math.abs(screen.orientation?.angle ?? 0) % 180 === 90 ? [e.beta, e.gamma] : [e.gamma, e.beta];
      rest ||= { x, y }; rest.x = mix(rest.x, x, .01); rest.y = mix(rest.y, y, .01); lean.x = clamp((x - rest.x) / 22, -1, 1); lean.y = clamp((y - rest.y) / 26, -.8, .8);
    });
  }
  ['keydown', 'pointerdown'].forEach(k => addEventListener(k, () => { goal = null; }, { passive: true }));
  addEventListener('keydown', e => {
    const dir = { ArrowDown: 1, PageDown: 1, ' ': e.shiftKey ? -1 : 1, ArrowUp: -1, PageUp: -1 }[e.key], y = aim ?? scrollY;
    if (!dir || e.ctrlKey || e.metaKey || e.altKey || root.classList.contains('open') || (e.key === ' ' && e.target.closest?.('a,button,summary')) || !inBook(y) || !inBook(scrollY)) return;
    const next = nextStop(y, dir); if (next === undefined) return; e.preventDefault(); if (e.repeat && e.timeStamp - push.used < 700) return glide(y, 7.5); push.used = e.timeStamp; turn(next);
  });

  // fingers: the page follows the finger, then glides to the next speaker
  let drag = null, idle;
  let way = 0, prev = 0;
  const settle = () => { const y = scrollY; if (drag || goal !== null || !(inBook(y) || way > 0 && y < book.stops[0] && y > book.stops[0] - vh * .5)) return; const near = book.stops.reduce((a, b) => Math.abs(b - y) < Math.abs(a - y) ? b : a); if (Math.abs(near - y) > 2) turn(near); };
  if (book) {
    book.el.addEventListener('touchstart', e => { clearTimeout(idle); drag = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, from: scrollY, home: aim ?? scrollY, t: e.timeStamp, on: null } : null; }, { passive: true });
    book.el.addEventListener('touchmove', e => {
      if (!drag) return; const f = e.touches[0], dy = drag.y - f.clientY;
      if (drag.on === null) { const dx = drag.x - f.clientX, dir = Math.sign(dy); if (!dy && !dx) return; drag.on = e.cancelable && e.touches.length === 1 && Math.abs(dy) >= Math.abs(dx) && inBook(drag.from) && inBook(drag.home) && nextStop(drag.home, dir) !== undefined; if (!drag.on) aim = null; }
      if (!drag.on) return; if (e.cancelable) e.preventDefault();
      const lo = nextStop(drag.home, -1) ?? book.stops[0], hi = nextStop(drag.home, 1) ?? book.stops.at(-1); drag.dy = dy; goal = null; scrollTo({ top: clamp(drag.from + dy, Math.min(lo, drag.from), Math.max(hi, drag.from)), behavior: 'instant' });
    }, { passive: false });
    const lift = e => { const d = drag; drag = null; if (!d?.on) { idle = setTimeout(settle, 160); return; } const far = Math.abs(d.dy) > (e.timeStamp - d.t < 350 ? 14 : 46); turn(far ? nextStop(d.home, Math.sign(d.dy)) ?? d.home : d.home); };
    book.el.addEventListener('touchend', lift, { passive: true }); book.el.addEventListener('touchcancel', lift, { passive: true });
    if (!fine) addEventListener('scroll', () => { if (scrollY !== prev) way = scrollY - prev; prev = scrollY; if (goal !== null || drag) return; clearTimeout(idle); idle = setTimeout(settle, 160); }, { passive: true });
  }

  // a link to a speaker opens the book at that page
  function where(id) {
    for (const it of items) { const k = $$('[data-who]', it.el).findIndex(a => a.id === id); if (k >= 0) return it.top + it.s.stop(k) * (it.h - vh); }
    const el = document.getElementById(id), g = items.find(i => i.el === el); if (g && el.dataset.land) return g.top + el.dataset.land * (g.h - vh);
    return el ? el.getBoundingClientRect().top + scrollY - (el.matches('.tall') ? 0 : 64) : null;
  }
  function jump(id, focus) {
    const y = where(id); if (y === null) return false; goal = null; aim = inBook(y) ? y : null; scrollTo({ top: y, behavior: 'instant' }); Y = scrollY;
    if (focus) { const el = document.getElementById(id); el.tabIndex = -1; el.focus({ preventScroll: true }); } return true;
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href*="#"]'); if (!a || a.pathname !== location.pathname) return;
    const id = a.hash.slice(1); if (id && jump(id, true)) { e.preventDefault(); history.replaceState(null, '', a.hash); }
  });

  addEventListener('hashchange', () => { if (location.hash) jump(location.hash.slice(1)); });

  const again = () => { if (on && root.clientWidth === vw && root.scrollHeight === H && cv.clientHeight + BAR === lv && ($('.stage')?.clientHeight || vh) === vh) return; clearTimeout(rt); rt = setTimeout(measure, 90); };
  new ResizeObserver(again).observe(document.body); addEventListener('resize', again);
  const land = () => { if (location.hash) jump(location.hash.slice(1)); };
  // a phone can take the 3D away from a page in the background. When it comes back, light it again
  cv.addEventListener('webglcontextrestored', () => { relight(gl, items.map(it => it.s)); measure(); });
  measure(); land(); if (document.readyState !== 'complete') addEventListener('load', () => setTimeout(land, 80));
  requestAnimationFrame(tick);
  // get every scene ready while the visitor reads the first screen, so nothing stutters later
  items.reduce((wait, it) => wait.then(() => gl.compileAsync(it.s.scene, it.s.cam)).then(() => { soon.push(it); }).catch(() => {}), Promise.resolve());

  // for testing: go to a place and settle there
  window.__at = (sel, p, n = 150) => {
    const it = sel ? items.find(i => i.el.matches(sel)) : null;
    const y = it ? (it.s.flow ? it.top - vh + p * (it.h + vh) : it.top + p * (it.h - vh)) : p * (H - vh);
    scrollTo(0, y); Y = scrollY; for (let i = 0; i < n; i++) { dry = i < n - 1; step(1 / 60, 3000 + i * 16); } dry = false;
  };
}
