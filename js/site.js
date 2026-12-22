// The page: normal scrolling text, with one drawing surface behind it that shows the 3D scene for the part on screen.
import { THREE, clamp, mix, smooth } from './scenes.js';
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
const days = Math.ceil((Date.parse('2027-03-13T08:30:00+05:30') - Date.now()) / 864e5);
$$('[data-days]').forEach(e => { e.textContent = days > 1 ? `${days} days to go` : days === 1 ? 'Tomorrow' : days === 0 ? 'Today' : ''; });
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
if (gl) start();

async function start() {
  root.classList.add('live');
  const cv = gl.domElement; cv.id = 'paper'; cv.setAttribute('aria-hidden', 'true'); document.body.prepend(cv);
  await Promise.all(['100px Dela', '600 40px Bric'].map(f => document.fonts.load(f))).catch(() => {});
  gl.outputColorSpace = THREE.LinearSRGBColorSpace; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.autoClear = false; gl.setClearColor(0, 1);
  let vw = 0, vh = 0, lv = 0, H = 1, q = 1.5, Y = scrollY, last = 0, slow = 0, warm = 0, on = false, shown = true, dry = false, goal = null, at = 0, pull = 0, rt;
  try { q = +sessionStorage.q || q; } catch {}
  const ptr = { x: 0, y: 0, sx: 0, sy: 0, on: 0 }, bar = $('#progress');
  const items = $$('[data-scene]').map(el => ({ el, s: SCENES[el.dataset.scene](el, gl), beats: [], ease: el.dataset.scene === 'speakers' ? .012 : .03, from: (el.dataset.part || '0,1').split(',').map(Number) }));
  items.forEach(it => {
    $$('[data-who]', it.el).forEach((a, k) => { a.dataset.at = it.s.at(k).join(); });
    it.beats = $$('.beat', it.el).map(el => ({ el, at: el.dataset.at.split(',').map(Number), bits: el.dataset.at.startsWith('0,') ? [] : el.matches('.who') ? [...el.children].filter(e => e.tagName !== 'IMG') : el.matches('.names') ? [...el.children] : $$('h2,h3', el).flatMap(split) }));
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
    items.forEach(it => { const b = it.el.getBoundingClientRect(); it.top = b.top + scrollY; it.h = b.height; it.s.cam.aspect = w / h; it.s.size(w, h, free(it, w, h)); });
    on = true;
  }

  function words(it, p) {
    for (const { el, at: [a, z], bits } of it.beats) {
      const k = (a <= 0 ? 1 : smooth(a, a + it.ease, p)) * (z >= 1 ? 1 : 1 - smooth(z - it.ease, z, p)), d = p < a + it.ease ? 1 : -1;
      css(el, 'opacity', k.toFixed(3)); css(el, 'visibility', k < .01 ? 'hidden' : 'visible');
      css(el, 'transform', k > .999 || (bits.length && d > 0) ? 'none' : `translate3d(0,${((1 - k) * d * 30).toFixed(1)}px,0)`);
      // the words drop in one after another, and settle like the big letters
      if (bits.length && k > .01) for (let i = 0, n = bits.length; i < n; i++) { const q = clamp((p - a) / it.ease * .62 - i / n * .75), e = 1 - (1 - q) ** 3; css(bits[i], 'opacity', Math.min(1, q * 2).toFixed(2)); css(bits[i], 'transform', q >= 1 ? 'none' : `translate3d(0,${((1 - e) * -38).toFixed(1)}px,0) rotate(${((1 - e) * (i % 2 ? 7 : -7)).toFixed(2)}deg)`); }
    }
  }

  function draw(t, dt) {
    let first = true; const y = scrollY;
    for (const it of items) {
      const { s } = it, end = it.top + it.h - vh;
      const p = s.flow ? (Y + vh - it.top) / (it.h + vh) : clamp((Y - it.top) / Math.max(1, end - it.top));
      const off = s.flow ? 0 : y < it.top ? y - it.top : y > end ? y - end : 0;   // the scene arrives and leaves with its part of the page
      if (s.flow ? p <= 0 || p >= 1 : off <= -lv || off >= vh) continue;
      words(it, p); s.words?.(p); if (dry && !s.loose) continue;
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
    const k = 1 - Math.exp(-dt * 6); ptr.sx = mix(ptr.sx, ptr.x * ptr.on, k); ptr.sy = mix(ptr.sy, ptr.y * ptr.on, k);
    draw(now / 1000, dt);
  }
  // each scene is drawn once, out of sight, soon after the page opens, so its first real frame does not stutter
  const soon = [], tiny = new THREE.WebGLRenderTarget(4, 4);
  function tick(now) {
    requestAnimationFrame(tick); if (document.hidden || !on) { last = 0; return; }
    const gap = last ? now - last : 16.7, dt = Math.min(.05, gap / 1000); last = now;
    if (goal !== null) {
      if (Math.abs(scrollY - at) > 3) goal = null;
      else {   // a soft spring: it starts gently, glides, and never overshoots
        const w = 13, x = at - goal, a = (pull + w * x) * dt, e = Math.exp(-w * dt); at = goal + (x + a) * e; pull = (pull - w * a) * e;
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

  if (fine) {
    addEventListener('wheel', e => {
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || root.classList.contains('open')) return;
      e.preventDefault(); if (goal === null) { goal = at = scrollY; pull = 0; }
      goal = clamp(goal + clamp(e.deltaY * (e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? vh : 1), -vh, vh), 0, H - vh);
    }, { passive: false });
    addEventListener('pointermove', e => { ptr.x = e.clientX / vw * 2 - 1; ptr.y = 1 - e.clientY / vh * 2; ptr.on = 1; }, { passive: true });
    document.addEventListener('pointerleave', () => { ptr.on = 0; });
  }
  ['keydown', 'pointerdown'].forEach(k => addEventListener(k, () => { goal = null; }, { passive: true }));

  // a link to a speaker opens the book at that page
  function where(id) {
    for (const it of items) { const k = $$('[data-who]', it.el).findIndex(a => a.id === id); if (k >= 0) return it.top + it.s.stop(k) * (it.h - vh); }
    const el = document.getElementById(id), g = items.find(i => i.el === el); if (g && el.dataset.land) return g.top + el.dataset.land * (g.h - vh);
    return el ? el.getBoundingClientRect().top + scrollY - (el.matches('.tall') ? 0 : 64) : null;
  }
  function jump(id, focus) {
    const y = where(id); if (y === null) return false; goal = null; scrollTo({ top: y, behavior: 'instant' }); Y = scrollY;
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
