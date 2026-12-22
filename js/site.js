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

let gl;
if (!still) try { gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); } catch {}
if (gl) start();

async function start() {
  root.classList.add('live');
  const cv = gl.domElement; cv.id = 'paper'; cv.setAttribute('aria-hidden', 'true'); document.body.prepend(cv);
  await Promise.all(['100px Dela', '600 40px Bric'].map(f => document.fonts.load(f))).catch(() => {});
  gl.outputColorSpace = THREE.LinearSRGBColorSpace; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.autoClear = false; gl.setClearColor(0, 1);
  let vw = 0, vh = 0, lv = 0, H = 1, q = 1.5, Y = scrollY, last = 0, slow = 0, n = 0, warm = 0, on = false, shown = true, dry = false, goal = null, at = 0, rt;
  try { q = +sessionStorage.q || q; } catch {}
  const ptr = { x: 0, y: 0, sx: 0, sy: 0, on: 0 }, bar = $('#progress');
  const items = $$('[data-scene]').map(el => ({ el, s: SCENES[el.dataset.scene](el, gl), beats: [], ease: el.dataset.scene === 'speakers' ? .012 : .03, from: (el.dataset.part || '0,1').split(',').map(Number) }));
  items.forEach(it => {
    $$('[data-who]', it.el).forEach((a, k) => { a.dataset.at = it.s.at(k).join(); });
    it.beats = $$('.beat', it.el).map(el => ({ el, at: el.dataset.at.split(',').map(Number) }));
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
    gl.setPixelRatio(Math.min(devicePixelRatio, q)); gl.setSize(w, lv - BAR, false);
    items.forEach(it => { const b = it.el.getBoundingClientRect(); it.top = b.top + scrollY; it.h = b.height; it.s.cam.aspect = w / h; it.s.size(w, h, free(it, w, h)); });
    on = true;
  }

  function words(it, p) {
    for (const { el, at: [a, z] } of it.beats) {
      const k = (a <= 0 ? 1 : smooth(a, a + it.ease, p)) * (z >= 1 ? 1 : 1 - smooth(z - it.ease, z, p)), d = p < a + it.ease ? 1 : -1;
      css(el, 'opacity', k.toFixed(3)); css(el, 'visibility', k < .01 ? 'hidden' : 'visible');
      css(el, 'transform', k > .999 ? 'none' : `translate3d(0,${((1 - k) * d * 30).toFixed(1)}px,0)`);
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
    Y = Math.abs(Y - scrollY) > vh * 2.5 ? scrollY : mix(Y, scrollY, 1 - Math.exp(-dt * 13)); if (Math.abs(Y - scrollY) < .05) Y = scrollY;
    const k = 1 - Math.exp(-dt * 6); ptr.sx = mix(ptr.sx, ptr.x * ptr.on, k); ptr.sy = mix(ptr.sy, ptr.y * ptr.on, k);
    draw(now / 1000, dt);
  }
  function tick(now) {
    requestAnimationFrame(tick); if (document.hidden || !on) { last = 0; return; }
    const gap = last ? now - last : 16.7, dt = Math.min(.05, gap / 1000); last = now;
    if (goal !== null) {
      if (Math.abs(scrollY - at) > 3) goal = null;
      else { at = mix(at, goal, 1 - Math.exp(-dt * 10)); if (Math.abs(goal - at) < .4) at = goal; scrollTo({ top: at, behavior: 'instant' }); if (at === goal) goal = null; }
    }
    step(dt, now);
    // on a slow device, draw fewer pixels rather than fewer frames
    if (++warm > 60 && gap < 250) { slow += gap; if (++n === 40) { if (slow / 40 > 21 && q > .8) { q = Math.max(.75, q * .8); try { sessionStorage.q = q; } catch {} measure(); step(0, now); } slow = n = 0; } }
  }

  if (fine) {
    addEventListener('wheel', e => {
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || root.classList.contains('open')) return;
      e.preventDefault(); if (goal === null) goal = at = scrollY;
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
  items.reduce((wait, { s }) => wait.then(() => gl.compileAsync(s.scene, s.cam)).catch(() => {}), Promise.resolve());

  // for testing: go to a place and settle there
  window.__at = (sel, p, n = 150) => {
    const it = sel ? items.find(i => i.el.matches(sel)) : null;
    const y = it ? (it.s.flow ? it.top - vh + p * (it.h + vh) : it.top + p * (it.h - vh)) : p * (H - vh);
    scrollTo(0, y); Y = scrollY; for (let i = 0; i < n; i++) { dry = i < n - 1; step(1 / 60, 3000 + i * 16); } dry = false;
  };
}
