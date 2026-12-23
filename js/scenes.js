// Eight 3D scenes made of loose pieces that fly in and lock together. Each gets p (0 to 1) for its part of the page.
import * as THREE from './three.js';   // three.js r170, with only the parts these scenes use
import GLYPHS from './glyphs.js';
THREE.ColorManagement.enabled = false;   // keep TEDx red exactly #EB0028
// soft shadows look at 16 points for every pixel. Only the edge of a shadow needs that: elsewhere the 4 corners agree, and 4 are enough
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/(#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \)[\s\S]*?uv -= f \* texelSize;)/, `$1
  float corners = texture2DCompare( shadowMap, uv - texelSize, shadowCoord.z ) + texture2DCompare( shadowMap, uv + 2.0 * texelSize, shadowCoord.z ) + texture2DCompare( shadowMap, uv + vec2( - dx, 2.0 * dy ), shadowCoord.z ) + texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, - dy ), shadowCoord.z );
  if ( corners < 0.5 ) shadow = 0.0; else if ( corners > 3.5 ) shadow = 1.0; else`);
export { THREE };
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const RED = '#EB0028', V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), D = Math.PI / 180, val = value => ({ value });
const rnd = (i, a) => { const v = Math.sin(i * 12.9898 + a * 78.233) * 43758.5453; return v - Math.floor(v) - .5; };
const HASH = 'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} mat3 spin(vec3 a){vec3 c=cos(a),s=sin(a);return mat3(c.y,0,-s.y,0,1,0,s.y,0,c.y)*mat3(1,0,0,0,c.x,s.x,0,-s.x,c.x)*mat3(c.z,s.z,0,-s.z,c.z,0,0,0,1);}';

/* ---------- a dark photo studio: soft lights to reflect, one lamp with shadows, a floor and a wall ---------- */
let env;
function softbox(gl) {
  const s = new THREE.Scene(), box = (w, h, x, y, z, v) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); }; s.background = new THREE.Color(.03, .03, .03);
  box(9, 3, 0, 9, 3, 5); box(2, 9, -9, 2, 4, 3.4); box(1.2, 8, 9, 1, 5, 2.6); box(12, .6, 0, -2, 10, .8); return new THREE.PMREMGenerator(gl).fromScene(s, .02).texture;
}
export function relight(gl, all) {   // the drawing surface was lost and came back empty
  env = softbox(gl); all.forEach(s => { if (s.scene.environment) s.scene.environment = env; s.scene.traverse(o => { if (o.shadow) o.shadow.needsUpdate = true; }); });
}
function studio(gl, { floor = '#1b1b1c', wall = '#121213', wallZ = -6, power = 1500, size = 1024 } = {}) {
  const scene = new THREE.Scene();
  env ||= softbox(gl);
  scene.environment = env; scene.environmentIntensity = .75;
  const key = new THREE.SpotLight('#fff', power, 0, .62, .8, 2); key.position.set(-5, 13, 15); key.castShadow = true; key.shadow.mapSize.set(size, size); key.shadow.radius = 5; key.shadow.bias = -.0008; key.shadow.normalBias = .06; key.shadow.camera.near = 5; key.shadow.camera.far = 44; const amb = new THREE.AmbientLight('#fff', .25); scene.add(key, key.target, amb);
  const g = new THREE.PlaneGeometry(120, 60), fl = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: floor })), wl = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: wall })); fl.rotation.x = -Math.PI / 2; wl.position.z = wallZ; fl.receiveShadow = wl.receiveShadow = true; scene.add(fl, wl);
  return { scene, key, amb, floor: fl, wall: wl };
}
const gloss = c => new THREE.MeshStandardMaterial({ color: c, roughness: .24 });

/* ---------- 3D letters ---------- */
const geos = {}, SIZE = 2.5;
function letter(c) {
  if (geos[c]) return geos[c]; const sp = new THREE.ShapePath(), k = SIZE / 1000;
  for (const [t, ...a] of GLYPHS[c].c) { const v = a.map((n, i) => n * (i % 2 ? -k : k)); if (t === 'M') sp.moveTo(...v); else if (t === 'L') sp.lineTo(...v); else if (t === 'Q') sp.quadraticCurveTo(...v); else sp.bezierCurveTo(...v); }
  // the largest outline is the letter, anything inside it is an opening
  const subs = sp.subPaths.map(q => ({ q, a: Math.abs(THREE.ShapeUtils.area(q.getPoints(6))) })).sort((a, b) => b.a - a.a), sh = new THREE.Shape(); sh.curves = subs[0].q.curves; sh.holes = subs.slice(1).map(u => { const h = new THREE.Path(); h.curves = u.q.curves; return h; });
  const g = new THREE.ExtrudeGeometry(sh, { depth: .46, bevelEnabled: true, bevelThickness: .13, bevelSize: .09, bevelOffset: -.05, bevelSegments: 3, curveSegments: 7 }); g.computeBoundingBox(); const b = g.boundingBox, m = b.getCenter(V3()); g.translate(-m.x, -m.y, -m.z);
  return geos[c] = { g, w: b.max.x - b.min.x, h: b.max.y - b.min.y };
}
// a loose piece: pulled to its place by a spring, pushed away by the pointer and by its neighbours
class Piece {
  constructor(c, mat, scene, i) { this.L = letter(c); this.sc = 1; this.c = c; this.i = i; this.m = new THREE.Mesh(this.L.g, mat); this.m.castShadow = this.m.receiveShadow = true; scene.add(this.m); this.home = V3(); this.to = V3(); this.v = V3(); this.tw = V3(); this.tv = V3(); this.q = new THREE.Quaternion(); this.qt = new THREE.Quaternion(); this.new = true; }
}
const T1 = V3(), E1 = new THREE.Euler(), Q1 = new THREE.Quaternion();
function move(ps, dt, stiff, hand, apart) {
  const n = Math.max(1, Math.min(3, Math.round(dt * 60))), h = Math.min(dt, .05) / n;
  for (let s = 0; s < n; s++) {
    if (apart > .01) for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) { T1.subVectors(ps[i].m.position, ps[j].m.position); const d = T1.length(); if (d < 2.3 && d > .01) { T1.multiplyScalar((2.3 - d) * 26 * apart * h / d); ps[i].v.add(T1); ps[j].v.sub(T1); } }
    for (const o of ps) { const P = o.m.position; if (o.new) { P.copy(o.to); o.q.copy(o.qt); o.m.scale.setScalar(o.sc); o.new = false; } const sc = mix(o.m.scale.x, o.sc, 1 - Math.exp(-h * 7)); o.m.scale.set(sc, sc, sc * (o.deep || 1));
      o.v.addScaledVector(T1.subVectors(o.to, P), stiff * h);
      if (hand) { T1.set(P.x - hand.x, P.y - hand.y, 0); const d = T1.length(), r = 2.1; if (d < r) { const f = (1 - d / r); o.v.addScaledVector(T1.normalize(), f * 210 * h); o.v.z -= f * 60 * h; o.tv.x -= T1.y * f * 70 * h; o.tv.y += T1.x * f * 70 * h; o.tv.z += (hand.vx * T1.y - hand.vy * T1.x) * f * 2 * h; } }
      o.v.multiplyScalar(Math.exp(-h * Math.sqrt(stiff) * 1.25)); P.addScaledVector(o.v, h);
      o.tv.addScaledVector(o.tw, -26 * h).multiplyScalar(Math.exp(-h * 5)); o.tw.addScaledVector(o.tv, h);
      o.q.slerp(o.qt, 1 - Math.exp(-h * Math.sqrt(stiff) * .75)); o.m.quaternion.setFromEuler(E1.set(o.tw.x, o.tw.y, o.tw.z)).multiply(o.q); o.m.visible = Math.abs(P.y) < 20; }
  }
}
const row = (ls, y, gap) => { const W = ls.reduce((a, o) => a + (o ? o.L.w : .75) + gap, -gap); let x = -W / 2; for (const o of ls) { const w = o ? o.L.w : .75; if (o) o.home.set(x + w / 2, y, 0); x += w + gap; } return W; };
const span = (ls, gap) => ls.reduce((a, o) => a + (o ? o.L.w : .75) + gap, -gap);
function pointer(ptr, cam, H, X, hand, dt) { const x = (ptr.x + 0) * X, y = ptr.y * H / 2, k = 1 / Math.max(dt, .008); hand.vx = clamp((x - hand.x) * k, -30, 30); hand.vy = clamp((y - hand.y) * k, -30, 30); hand.x = x; hand.y = y; return ptr.on ? hand : null; }

/* ---------- 1. Beyond the Possible, gravity off, 13 MAR ---------- */
export function letters(el, gl) {
  const st = studio(gl), { scene } = st, white = gloss('#f4f4f4'), red = gloss(RED), cam = new THREE.PerspectiveCamera(2 * Math.atan(5 / 26) / D, 1, 1, 90), hand = { x: 0, y: 99, vx: 0, vy: 0 };
  let id = 0; const make = (s, m) => [...s].map(c => new Piece(c, m, scene, id++)), A = make('BEYOND', white), T = make('THE', white), P = make('POSSIBLE', white), N = make('13', red), M = make('MAR', white), all = [...A, ...T, ...P], date = [...N, ...M]; P[4].m.material = red;
  const order = new Map([...all.filter(o => o !== P[4]), P[4]].map((o, i) => [o, i < 16 ? i * .075 : 1.75])); let born = -1, dayAt = 0, box = [0, 0];
  // the days left, counted from midnight to midnight in India, as letters that take turns with the date
  const today = () => Math.max(0, Date.UTC(2027, 2, 13) / 864e5 - Math.floor((Date.now() + 198e5) / 864e5)); let left = -1, N2 = [], M2 = [], daysTo = [];
  const recount = () => { if (left === today()) return false; left = today(); daysTo.forEach(o => scene.remove(o.m)); N2 = make(String(left), red); M2 = make(left === 1 ? 'DAY' : 'DAYS', white); daysTo = [...N2, ...M2]; return true; }; recount();
  let H = 10, X = 9, FY = -4, tall = false, dist = 26, air = 1, down = 1, deep = 1;
  return { scene, cam, loose: true,
    size(w, h) { const fresh = w !== box[0] || h !== box[1]; box = [w, h]; tall = w < h * .9; const asp = w / h, g = .16; H = tall ? 20 : 10; X = H / 2 * asp; if (!tall && X < 7.4) { X = 7.4; H = 14.8 / asp; } dist = (tall ? 1.35 : 2.6) * H; cam.fov = 2 * Math.atan(H / 2 / dist) / D; cam.far = dist + 60; deep = tall ? 1.75 : 1;   // a phone stands closer to deeper letters, so their sides show
      // the words fill the space between the menu and the text of that moment, on every screen
      const at = px => H / 2 - H * px / h, top = q => Math.min(h, ...[...el.querySelectorAll(q)].map(e => e.offsetTop)), room = q => { const a = at(64 + h * .02), b = at(top(q) - h * .02); return [(a + b) / 2, a - b]; };
      const set = (rows, [mid, tallest], gap, most, side) => { const W = 2 * X - side, last = Math.min(most, W / Math.max(...rows.map(r => span(r, gap)))), ks = rows.map(r => tall ? Math.min(most, last * 1.9, W / span(r, gap)) : last), hs = ks.map(k => k * 2.15), f = Math.min(1, tallest / hs.reduce((a, b) => a + b, 0)); let y = mid + hs.reduce((a, b) => a + b, 0) * f / 2; rows.forEach((r, i) => { const k = ks[i] * f; y -= hs[i] * f / 2; row(r, 0, gap); for (const o of r) if (o) { o.home.x *= k; o.home.y = y; o.k = k * (hs[i] - .22) / hs[i] * 1.04; } y -= hs[i] * f / 2; }); };
      set([A, T, P], room('.start'), g, 1.12, tall ? .9 : 1.5); set(tall ? [N, M] : [[...N, null, ...M]], room('.datum'), .22, 1.9, tall ? 1.4 : 3); set(tall ? [N2, M2] : [[...N2, null, ...M2]], room('.datum'), .22, 1.9, tall ? 1.4 : 3);
      FY = -H / 2 + (tall ? 2.3 : 1.15) * H / (tall ? 20 : 10); st.floor.position.y = FY; const big = H / 10; st.key.target.position.set(0, FY + 2, 0); st.key.position.set(-5 * big, 13 * big, 15 * big); st.key.shadow.camera.far = 44 * big; st.key.intensity = 1500 * big * big; st.wall.position.z = -6 * (tall ? 1.2 : 1);
      const c = tall ? 3 : 6, rs = Math.ceil(17 / c), [am, ah] = room('.low'), e = tall ? 4 : 9; air = Math.min(1.15, 2 * X / c / 2.75, ah / rs / 2.5); down = Math.min(1, X * 1.8 / e / (tall ? 2.5 : 1.6));
      all.forEach((o, i) => { const j = (i * 7) % 17, z = (i * 5) % 17; o.air = V3(((j % c + .5) / c - .5) * X * 1.8 + Math.sin(i * 5) * .3, am - ((Math.floor(j / c) + .5) / rs - .5) * (ah - .3) + Math.cos(i * 3) * .2, Math.sin(i * 9) * (tall ? 2.6 : 1.1)); o.down = V3(((z % e + .5) / e - .5) * X * 1.8, FY + .36 * down * deep, 1.4 - Math.floor(z / e) * (tall ? 2.5 : 2.7) * down); }); [...all, ...date, ...daysTo].forEach(o => { o.new ||= fresh; o.deep = deep; }); },
    frame(p, t, dt, ptr) {
      const fall = p > .1 && p < .335, fly = p >= .335, gone = p > .64, day = p > .68; let k = 60;
      if (born < 0) born = t; if (!day) dayAt = t; else if (recount()) this.size(...box); const turned = left > 0 && (t - dayAt) % 9 > 4.2;
      all.forEach((o, i) => { const late = (i * 7 % 17) / 17 * .03; if (p < .1 + late * .6) { o.to.copy(o.home); if (tall) o.qt.setFromEuler(E1.set(Math.sin(t * .6 + i * .3) * .07, Math.sin(t * .8 - i * .45) * .2, 0)); else o.qt.identity(); o.sc = o.k; if (t - born < order.get(o) + .25) { o.to.y = H / 2 + 5; o.to.z = 3; o.qt.setFromEuler(E1.set(rnd(i, 1) * 4, rnd(i, 2) * 4, rnd(i, 3) * 3)); } }
        else if (p < .335 + late) { o.sc = down; o.to.copy(o.down); o.qt.setFromEuler(E1.set(-Math.PI / 2, 0, rnd(i, 3) * 2.6, 'YXZ')); }
        else { o.sc = air; o.to.copy(o.air); o.to.y += Math.sin(t * .8 + i * 1.3) * .32; o.to.x += Math.cos(t * .5 + i) * .2; const w = t * .28 + p * 9; o.qt.setFromEuler(E1.set(Math.sin(w + i * 2.1) * .9, Math.cos(w * .8 + i * 1.7) * 1.1, Math.sin(w * .6 + i * 4) * 1.2)); if (p > .62 + late) o.to.y = H / 2 + 6 + (i % 4) * 2; } });
      date.forEach((o, i) => { const on = p > .67 + i * .012; o.sc = o.k; o.to.copy(o.home); if (!on) o.to.set(o.home.x * 1.5, -FY + 13 + i, 2); o.qt.setFromEuler(E1.set(on ? 0 : rnd(i, 1) * 6, on ? Math.sin(t * .7 + i) * (tall ? .2 : .05) : rnd(i, 2) * 6, 0)); if (on && turned && (t - dayAt) % 9 > 4.2 + i * .06) { o.sc = .001; o.to.z = -3; o.qt.setFromEuler(E1.set(-3, 0, 0)); } });
      daysTo.forEach((o, i) => { const on = turned && (t - dayAt) % 9 > 4.32 + i * .06; o.to.copy(o.home); o.sc = on ? o.k : .001; if (!on) o.to.z = -3; o.qt.setFromEuler(E1.set(on ? 0 : 3, on ? Math.sin(t * .7 + i) * (tall ? .2 : .05) : 0, 0)); });
      const h = pointer(ptr, cam, H, X, hand, dt); move(all, dt, fall ? 75 : fly ? (gone ? 16 : 11) : k, fall ? null : h, fly && !gone ? air * air : 0); move(date, dt, day ? 46 : 20, day && !turned ? h : null, 0); move(daysTo, dt, 46, turned ? h : null, 0); for (const o of [...date, ...daysTo]) o.m.visible = o.m.visible && o.m.scale.x > .02;
      if (fall) for (const o of all) if (o.m.position.y < o.down.y) { o.m.position.y = o.down.y; if (o.v.y < 0) o.v.y *= -.32; }
      cam.position.set(ptr.sx * (tall ? 5 : .8), mix(tall ? -1.6 : .9, tall ? 7 : 2.6, smooth(.09, .16, p) * (1 - smooth(.3, .4, p))) + ptr.sy * (tall ? 1.4 : .3), dist); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); } };
}

/* ---------- 2. The impossible triangle ----------
   Three real beams that never close. Seen from exactly one direction the two loose ends line up, and it looks
   like a solid triangle. Drawn without perspective, so the trick is exact. */
export function triangle() {
  const n = 8, at = []; for (let i = 0; i <= n; i++) at.push([i, 0, 0]); for (let i = 1; i <= n; i++) at.push([n, i, 0]); for (let i = 1; i <= n; i++) at.push([n, n, i]);
  const g = new THREE.InstancedBufferGeometry().copy(new THREE.BoxGeometry(1, 1, 1)); g.instanceCount = at.length; g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at.flat()), 3)); g.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(at.map((_, i) => i / (at.length - 1))), 1));
  const u = { uIn: val(0), uN: val(n), uT: val(0) }, mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: `
    attribute vec3 aAt; attribute float aI; uniform float uIn,uN,uT; varying vec3 vP,vN,vL; varying float vLoose; ${HASH}
    void main(){ float t=smoothstep(0.,1.,clamp(uIn*1.8-aI*.8,0.,1.)), f=1.-t; vec3 h=vec3(hash(vec2(aI*91.,1.)),hash(vec2(aI*57.,2.)),hash(vec2(aI*33.,3.)))-.5;
      mat3 m=spin(h*f*14.+f*vec3(sin(uT*.4+aI*30.),cos(uT*.35+aI*40.),0.)*.5); vec3 p=m*position*(1.012-.3*f)+aAt+h*f*17.+f*vec3(0.,sin(uT*.6+aI*50.)*.35,0.);
      vP=position+aAt; vL=position; vN=m*normal; vLoose=f; gl_Position=projectionMatrix*modelViewMatrix*vec4(p-vec3(uN*.6667,uN*.3333,0.),1.); }`, fragmentShader: `
    uniform float uN; varying vec3 vP,vN,vL; varying float vLoose;
    void main(){ if(vP.z>.5&&vLoose<.001){ vec3 o=vP-vec3(uN),lo=vec3(.5,-.5,-.5),hi=vec3(uN+.5,.5,.5),a=lo-o,b=hi-o; float t0=max(a.x,max(a.y,a.z)),t1=min(b.x,min(b.y,b.z)); if(t1-t0>.002)discard; }
      vec3 n=abs(normalize(vN)); if(!gl_FrontFacing)n*=.55; vec3 c=vec3(.922,0.,.157)*n.x*n.x+vec3(.46,0.,.07)*n.z*n.z+vec3(1.,.36,.44)*n.y*n.y; gl_FragColor=vec4(c,1.); }` }));
  mesh.frustumCulled = false; const o = new THREE.Group(), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 100); scene.add(o); o.add(mesh); mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(V3(1, 1, 1), V3(), V3(0, 1, 0))).invert();
  let tall = false, off = [0, 0];
  return { scene, cam, offset: () => off,
    size(w, h) { tall = w < h * .9; const k = tall ? Math.max(7.4 / (w / h) * .9, 11.5) : Math.max(9, 13 / (w / h)); cam.left = -k * w / h; cam.right = k * w / h; cam.top = k; cam.bottom = -k; off = tall ? [0, .17] : [.2, 0]; cam.updateProjectionMatrix(); },
    frame(p, t, dt, ptr) { u.uIn.value = smooth(-.05, .3, p); u.uT.value = t; const m = smooth(.46, .86, p); if (tall) { cam.zoom = 1 - m * .32; cam.updateProjectionMatrix(); } const hold = smooth(.28, .33, p) * (1 - smooth(.44, .48, p)), a = (1 - hold); o.rotation.set(m * .55 + ptr.sy * .2 * a * m, m * -2.5 + (1 - smooth(0, .3, p)) * 1.1 + ptr.sx * .3 * a * m, 0); } };
}

/* ---------- 3. The stage: one red circle, a spotlight, one hundred empty seats ---------- */
const pad = (w, h, d, r) => { const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r; s.absarc(a, b, r, 0, Math.PI / 2); s.absarc(-a, b, r, Math.PI / 2, Math.PI); s.absarc(-a, -b, r, Math.PI, Math.PI * 1.5); s.absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2); const g = new THREE.ExtrudeGeometry(s, { depth: d - .06, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelOffset: -.03, bevelSegments: 1, curveSegments: 3 }); g.translate(0, 0, -(d - .06) / 2); return g; };
const backG = () => pad(.94, 1.02, .16, .16), baseG = () => pad(.9, .8, .17, .1).rotateX(Math.PI / 2);
const glow = (uniforms, frag) => new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying vec2 vUv;varying vec3 vN,vE;void main(){vUv=uv;vec4 e=modelViewMatrix*vec4(position,1.);vE=e.xyz;vN=normalMatrix*normal;gl_Position=projectionMatrix*e;}', fragmentShader: 'varying vec2 vUv;varying vec3 vN,vE;uniform float k;' + frag });
export function stage(el, gl) {
  const st = studio(gl, { floor: '#131314', power: 0 }), { scene } = st, cam = new THREE.PerspectiveCamera(34, 1, .1, 90); st.wall.visible = false; scene.environmentIntensity = .16; st.amb.intensity = .12; st.key.position.set(.6, 13, -1.2); st.key.target.position.set(0, 0, 0); st.key.angle = .235; st.key.penumbra = .55; st.key.shadow.autoUpdate = false; st.key.shadow.needsUpdate = true;   // nothing here that casts a shadow moves
  const rim = new THREE.SpotLight('#fff', 0, 0, .9, 1, 2); rim.position.set(0, 9, -26); rim.target.position.set(0, 0, -8); scene.add(rim, rim.target);
  const carpet = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, .12, 120), new THREE.MeshStandardMaterial({ color: '#e8001c', roughness: 1, envMapIntensity: 0 })); carpet.position.y = .06; carpet.receiveShadow = carpet.castShadow = true; scene.add(carpet);
  const mat = new THREE.MeshStandardMaterial({ color: '#77777c', roughness: .42 }), back = new THREE.InstancedMesh(backG(), mat, 100), base = new THREE.InstancedMesh(baseG(), mat, 100), M = new THREE.Matrix4(), one = V3(1, 1, 1), ax = V3(1, 0, 0); back.frustumCulled = base.frustumCulled = false;
  for (let i = 0; i < 100; i++) { const r = Math.floor(i / 10), c = i % 10, x = (c - 4.5) * 1.12 + (c < 5 ? -.7 : .7), y = r * .26, z = -6.6 - r * 1.5; Q1.setFromAxisAngle(ax, .16); back.setMatrixAt(i, M.compose(V3(x, y + .92, z - .42), Q1, one)); Q1.identity(); base.setMatrixAt(i, M.compose(V3(x, y + .42, z), Q1, one)); } scene.add(back, base);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(.5, 2.95, 13, 72, 1, true), glow({ k: val(0) }, 'void main(){float f=pow(abs(dot(normalize(vN),normalize(vE))),1.5);gl_FragColor=vec4(vec3(1.,.95,.94)*f*(.05+.3*pow(vUv.y,1.7))*k*smoothstep(0.,.06,vUv.y),1.);}')); cone.position.set(.3, 6.5, -.6); cone.rotation.set(-.092, 0, -.046); scene.add(cone);
  // eight small lights, one for each speaker, and their long reflections on the floor
  const bulbs = [...Array(8)].map((_, i) => { const a = (i - 3.5) * .2, g = new THREE.Group(), b = new THREE.Mesh(new THREE.SphereGeometry(.085, 20, 14), new THREE.MeshBasicMaterial({ color: '#fff' })), h = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), glow({ k: val(0) }, 'void main(){float d=length(vUv-.5)*2.;gl_FragColor=vec4(vec3(1.,.5,.55)*pow(max(0.,1.-d),3.)*k,1.);}')), f = new THREE.Mesh(new THREE.PlaneGeometry(.5, 2.4), glow({ k: val(0) }, 'void main(){vec2 q=(vUv-.5)*2.;gl_FragColor=vec4(vec3(1.,.72,.75)*exp(-q.x*q.x*7.-q.y*q.y*3.)*.4*k,1.);}')); g.position.set(Math.sin(a) * 6.2, 0, Math.cos(a) * 6.2 - 2); b.position.y = h.position.y = .5; f.rotation.x = -Math.PI / 2; f.position.set(0, .012, .5); g.add(b, h, f); scene.add(g); return { g, b, h, f }; });
  // the scroll calls each light in turn, and time moves it: the light falls, and as it lands it brings its speaker's name
  const li = [...el.querySelectorAll('.names li')], v = bulbs.map(() => 0), was = [];
  let tall = false, off = [0, 0];
  return { scene, cam, loose: true, offset: () => off, size(w, h) { tall = w < h * .9; off = [0, tall ? .02 : .0]; const fit = tall ? Math.min(1, w / h * 1.55) : 1; bulbs.forEach(({ g }, i) => { g.position.x = Math.sin((i - 3.5) * .2) * 6.2 * fit; }); },
    frame(p, t, dt, ptr) { const on = smooth(.02, .16, p), e = smooth(.04, .7, p), fl = p < .16 ? .86 + .14 * Math.sin(p * 210) : 1; st.key.intensity = 600 * on * fl; cone.material.uniforms.k.value = on * fl; rim.intensity = 420 * smooth(.1, .4, p);
      bulbs.forEach(({ b, h, f }, i) => { const lit = p >= .47 + i * .047 && (!i || v[i - 1] > .4); v[i] = clamp(v[i] + (lit ? dt / .95 : -dt / .4)); const q = clamp(v[i] / .6), k = 1 - (1 - q) ** 3, n = smooth(.42, 1, v[i]), flash = Math.sin(Math.PI * clamp((v[i] - .4) / .6)), y = 7 * (1 - k) + .5 + Math.sin(t * .9 + i) * .03 * k; b.position.y = h.position.y = y; b.visible = h.visible = k > .001; h.material.uniforms.k.value = k + flash * 1.3; f.material.uniforms.k.value = k + flash; h.quaternion.copy(cam.quaternion);
        if (li[i] && was[i] !== n) { was[i] = n; const c = li[i].style; c.opacity = Math.min(1, n * 1.6).toFixed(3); c.visibility = n > .01 ? 'visible' : 'hidden'; c.transform = n >= 1 ? 'none' : `translate3d(0,${((1 - n) * 20).toFixed(1)}px,0)`; c.color = n >= 1 ? '' : `rgb(255,${Math.round(110 + 145 * n)},${Math.round(120 + 135 * n)})`; } });
      const a = mix(-.55, 0, e) + ptr.sx * .05, d = mix(tall ? 15 : 12, tall ? 19.5 : 14.2, e); cam.fov = tall ? 46 : 34; cam.position.set(Math.sin(a) * d, mix(2.2, tall ? 6.6 : 4.7, e) + ptr.sy * .25, Math.cos(a) * d); cam.lookAt(0, mix(1.5, tall ? .6 : .9, e), -1); cam.updateProjectionMatrix(); } };
}

/* ---------- 4. Speakers: points of light gather, then the real, flat photo ---------- */
export function speakers(el, gl) {
  const ids = [...el.querySelectorAll('[data-who]')].map(a => a.dataset.who), n = ids.length, L = .11, seg = (1 - L) / n, W = 480, Hh = 600, c = document.createElement('canvas'), x = c.getContext('2d'); c.width = W * 4; c.height = Hh * 2; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
  const tex = new THREE.CanvasTexture(c); tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; Promise.all(ids.map((id, i) => new Promise(ok => { const im = new Image(); im.onload = () => { x.drawImage(im, (i % 4) * W, Math.floor(i / 4) * Hh, W, Hh); ok(); }; im.onerror = ok; im.src = `img/${id}.jpg`; }))).then(() => { tex.needsUpdate = true; gl.initTexture(tex); });
  const nx = 176, ny = 220, N = nx * ny, uv = new Float32Array(N * 2), sd = new Float32Array(N * 4); for (let i = 0; i < N; i++) { uv[i * 2] = (i % nx + .5) / nx; uv[i * 2 + 1] = (Math.floor(i / nx) + .5) / ny; for (let k = 0; k < 4; k++) sd[i * 4 + k] = Math.random(); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); G.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); G.setAttribute('sd', new THREE.BufferAttribute(sd, 4));
  const AT = 'vec2 tile(float i,vec2 q){return (vec2(mod(i,4.),1.-floor(i/4.))+clamp(q,.003,.997))/vec2(4.,2.);}', u = { tx: val(tex), uA: val(0), uB: val(0), uF: val(1), uS: val(1), uT: val(0), uO: val(1), uP: val(V3()) };
  // uF: 0 the photo of A, .5 loose lights, 1 the photo of B
  const pts = new THREE.Points(G, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `uniform sampler2D tx; uniform float uA,uB,uF,uS,uT,uO; attribute vec4 sd; varying vec4 vC; ${AT}
    void main(){ float a=1.-smoothstep(0.,1.,clamp(uF*3.4-sd.x*.7,0.,1.)), b=smoothstep(0.,1.,clamp((uF-.5)*3.4-sd.z*.7,0.,1.)), h=max(a,b); float g=texture2D(tx,tile(uF<.5?uA:uB,uv)).r; float lum=pow(g,1.25);
      vec3 f=vec3((uv-.5)*vec2(3.2,4.),0.); float r=.3+7.*pow(sd.y,.7), w=floor(sd.x*3.)*2.0944+2.6*log(r+1.)+(sd.w-.5)*1.6+uT*.06+uF*2.2+uA*1.3; vec3 s=vec3(cos(w)*r*1.25,sin(w)*r*.62,(sd.z-.5)*5.+sin(w+1.)*1.2);
      vec3 P=mix(s,f,h); P.xy+=vec2(sin(uv.y*11.+uT),cos(uv.x*11.+uT*.8))*sin(h*3.14159)*.35; P.z+=sin(h*3.14159)*(sd.w-.3)*3.;
      vec4 v=modelViewMatrix*vec4(P,1.); gl_Position=projectionMatrix*v; float sz=mix(.012+.05*pow(sd.z,8.),mix(.008,.027,lum),h), px=sz*uS/-v.z; gl_PointSize=clamp(px,1.,mix(uS*.0036,60.,h)); float red=step(.92,sd.w)*(1.-h);
      vC=vec4(mix(vec3(1.),vec3(1.,.04,.2),red),mix(.3+.6*sd.z*sd.z,.05+1.1*lum,h)*uO*min(1.,px)); }`, fragmentShader: 'varying vec4 vC;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(vC.rgb*vC.a*smoothstep(.5,.25,d),1.);}' }));
  // the next photo slides in over the last in seven flat strips, each with a thin red edge
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 4), new THREE.ShaderMaterial({ transparent: true, depthTest: false, uniforms: { tx: u.tx, i: val(0), j: val(0), w: val(1), k: val(0) }, vertexShader: 'varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `uniform sampler2D tx;uniform float i,j,w,k;varying vec2 q;${AT} void main(){float n=floor(q.x*7.),g=clamp((w-n*.07)/.58,0.,1.);g=g*g*(3.-2.*g);float o=mod(n,2.),y=o<.5?q.y:1.-q.y,d=o<.5?1.:-1.;
      vec3 c=y<g||g>=1.?texture2D(tx,tile(j,vec2(q.x,q.y+d*(1.-g)))).rgb:texture2D(tx,tile(i,vec2(q.x,q.y-d*g))).rgb;if(abs(y-g)<.007&&g>0.&&g<1.)c=vec3(.9216,0.,.157);gl_FragColor=vec4(c,k);}` })); photo.renderOrder = 2; pts.frustumCulled = photo.frustumCulled = false;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, .1, 60); scene.add(pts, photo); let tall = false, off = [0, 0], base = 9, H = 720;
  return { scene, cam, offset: () => off, view(ox, o, r) { u.uS.value = H * r / (2 * Math.tan(15 * D)); }, at: k => [k ? L + seg * k : L * .92, k === n - 1 ? 1.1 : L + seg * (k + .8)], stop: k => L + seg * (k + .5),
    size(w, h, a) { H = h; tall = w < h * .9; const t = Math.tan(15 * D), asp = w / h, fh = Math.max(.2, (a.y1 - a.y0) / h), fw = (a.x1 - a.x0) / w; base = Math.max(4 / (fh * (tall ? .97 : .86)), 3.2 / (fw * .84 * asp)) / 2 / t; off = [.5 - (a.x0 + a.x1) / 2 / w, .5 - (a.y0 + a.y1) / 2 / h]; },
    frame(p, t, dt, ptr) { const q = Math.max(0, (p - L) / seg), i = Math.min(n - 1, Math.floor(q + .3)), inn = smooth(L * .8, L * .97, p), m = photo.material.uniforms, s = 1 - inn;
      u.uT.value = t; u.uF.value = .5 + .5 * clamp(p / (L * .95)); u.uO.value = s; pts.visible = s > .003; photo.visible = inn > .002; m.k.value = inn; m.i.value = Math.max(0, i - 1); m.j.value = i; m.w.value = i ? smooth(-.3, .42, q - i) : 1;
      cam.position.set(ptr.sx * .5 * s, ptr.sy * .3 * s, base); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); } };
}

/* ---------- 5. The day: blocks build a clock on the red carpet ---------- */
export function clock(el, gl) {
  const st = studio(gl, { floor: '#141415', power: 900 }), { scene } = st, cam = new THREE.PerspectiveCamera(36, 1, .1, 80), li = [...el.querySelectorAll('[data-h]')], hs = li.map(e => +e.dataset.h), n = hs.length, list = el.querySelector('.day'), mark = document.createElement('li'), ang = h => (h % 12) * 30 * D;
  st.wall.visible = false; st.key.position.set(-4, 11, 3); st.key.angle = .6; st.key.intensity = 620; scene.environmentIntensity = .5;
  const u = { uFrom: val(0), uTo: val(0) }, cm = new THREE.MeshStandardMaterial({ color: '#ea0020', roughness: 1, envMapIntensity: .1 }); cm.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vQ; uniform float uFrom,uTo;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat a=atan(vQ.x,-vQ.z); a=a<0.?a+6.28318:a; a=a<uFrom-.001?a+6.28318:a; float inn=smoothstep(uTo+.006,uTo-.006,a)*step(uFrom,a); diffuseColor.rgb*=mix(.26,.98,inn);'); };
  const carpet = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, .12, 120), cm); carpet.position.y = .06; carpet.receiveShadow = carpet.castShadow = true; scene.add(carpet);
  const box = new THREE.BoxGeometry(1, 1, 1), mat = new THREE.MeshStandardMaterial({ color: '#fff', roughness: .28 }), N = 60 + n, inst = new THREE.InstancedMesh(box, mat, N), M = new THREE.Matrix4(), P = V3(), S = V3(), col = new THREE.Color(), dark = new THREE.Color('#5a0a18'), hot = new THREE.Color('#ff1236'), wh = new THREE.Color('#f4f4f4'); inst.castShadow = inst.receiveShadow = true; inst.frustumCulled = false; for (let i = 0; i < N; i++) inst.setColorAt(i, wh); scene.add(inst);
  const hand = new THREE.Group(), hm = new THREE.MeshStandardMaterial({ color: '#fff', roughness: .22 }), bar = new THREE.Mesh(box, hm), hub = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .56, 40), hm); bar.scale.set(.19, .13, 1.75); bar.position.set(0, .27, -.72); hub.position.y = .28; hand.add(bar, hub);
  const minute = new THREE.Group(), long = new THREE.Mesh(box, hm); long.scale.set(.085, .1, 2.95); long.position.set(0, .47, -1.12); minute.add(long); bar.castShadow = hub.castShadow = long.castShadow = true; scene.add(hand, minute);
  mark.className = 'mark'; mark.setAttribute('aria-hidden', 'true'); list.append(mark);
  // the day runs at one steady speed, and everything follows the scroll through a soft spring, so nothing starts or stops suddenly
  let tall = false, off = [0, 0], seen = -9, s = 0, v = 0, rows = [], m = [0, 0, 0, 0]; const time = p => mix(hs[0], hs[n - 1], clamp((p - .2) / .74));
  return { loose: true, scene, cam, offset: () => off, size(w, h) { tall = w < h * .9; off = tall ? [0, .255] : [-.225, 0]; rows = li.map(e => [e.offsetTop, e.offsetHeight]); seen = -9; },
    frame(to, t, dt, ptr) {
      const fresh = t - seen > .3 || Math.abs(to - s) > .6; seen = t; if (fresh) { s = to; v = 0; } else { v += ((to - s) * 80 - v * 17.9) * dt; s += v * dt; }
      const p = s, h = time(p); let now = 0; while (now < n - 1 && h >= hs[now + 1] - .04) now++;
      if (rows.length) { const [y, e] = rows[now]; if (fresh) m = [y, 0, e, 0]; else { m[1] += ((y - m[0]) * 110 - m[1] * 21) * dt; m[0] += m[1] * dt; m[3] += ((e - m[2]) * 110 - m[3] * 21) * dt; m[2] += m[3] * dt; } mark.style.transform = `translate3d(0,${m[0].toFixed(2)}px,0) scaleY(${(m[2] / 100).toFixed(4)})`; mark.style.opacity = smooth(.12, .2, p).toFixed(3); }
      const a0 = ang(hs[0]), a1 = a0 + (h - hs[0]) * 30 * D, inn = smooth(-.06, .2, p); u.uFrom.value = a0; u.uTo.value = a1;
      for (let i = 0; i < N; i++) { const post = i >= 60, a = post ? ang(hs[i - 60]) : i * 6 * D, l = rnd(i, 9) + .5, f = 1 - smooth(0, 1, clamp(inn * 1.7 - l * .7)); let r, y, sx, sy, sz;
        if (post) { const k = smooth(hs[i - 60] - .5, hs[i - 60] + .05, h), now = k * (1 - smooth(.25, 1.2, h - hs[i - 60])); sy = .32 + k * .3 + now * .5; r = 3.42; sx = sz = .3; y = sy / 2; col.copy(dark).lerp(hot, k).lerp(wh, now); inst.setColorAt(i, col); } else { const b = i % 5 === 0; r = b ? 2.62 : 2.76; sx = b ? .11 : .055; sz = b ? .5 : .2; sy = .12; y = .18; }
        P.set(Math.sin(a) * r + rnd(i, 1) * f * 9, y + f * (3 + rnd(i, 2) * 5), -Math.cos(a) * r + rnd(i, 3) * f * 8); Q1.setFromEuler(E1.set(rnd(i, 4) * f * 12, -a + rnd(i, 5) * f * 9, rnd(i, 6) * f * 9)); inst.setMatrixAt(i, M.compose(P, Q1, S.set(sx, sy, sz))); }
      inst.instanceMatrix.needsUpdate = inst.instanceColor.needsUpdate = true; const hk = smooth(.04, .2, p); hand.position.y = (1 - hk) * 7; hand.rotation.set(0, -a1 + (1 - hk) * 5, (1 - hk) * 1.2);
      minute.position.y = (1 - hk) * 9; minute.rotation.set(0, -(h % 1) * 2 * Math.PI - (1 - hk) * 7, (1 - hk) * -1.2);   // both hands are true: one full turn of the long one for every hour
      const r = (p - .5) * .55 + ptr.sx * .08, z = tall ? 16.6 : 8.9; cam.fov = tall ? 40 : 38; cam.position.set(Math.sin(r) * z * .72, (tall ? 12 : 7.6) + ptr.sy * .3, Math.cos(r) * z * .78); cam.lookAt(0, .2, 0); cam.updateProjectionMatrix(); } };
}

/* ---------- 6. One hundred seats fall into rows ---------- */
export function seats(el, gl) {
  const st = studio(gl, { floor: '#161617', power: 1500 }), { scene } = st, cam = new THREE.PerspectiveCamera(32, 1, .1, 90), n = 10, mine = 36; st.wall.visible = false; st.key.position.set(-7, 14, 9); st.key.angle = .7; st.key.intensity = 1150; scene.environmentIntensity = .65;
  const mat = new THREE.MeshStandardMaterial({ color: '#fff', roughness: .38 }), back = new THREE.InstancedMesh(backG(), mat, 100), base = new THREE.InstancedMesh(baseG(), mat, 100); for (let i = 0; i < 100; i++) { const c = new THREE.Color(i === mine ? '#f5002c' : '#4b4b4e'); back.setColorAt(i, c); base.setColorAt(i, c); } for (const m of [back, base]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
  const G = new THREE.Matrix4(), M = new THREE.Matrix4(), v = V3(), s1 = V3(1, 1, 1), ax = V3(1, 0, 0); let tall = false, off = [0, 0], was = -1; st.key.shadow.autoUpdate = false;
  const lamp = new THREE.SpotLight('#fff', 0, 0, .13, .6, 2), beam = new THREE.Mesh(new THREE.CylinderGeometry(.25, 1.35, 13, 60, 1, true), glow({ k: val(0) }, 'void main(){float f=pow(abs(dot(normalize(vN),normalize(vE))),1.5);gl_FragColor=vec4(vec3(1.,.95,.94)*f*(.05+.34*pow(vUv.y,1.5))*k*smoothstep(0.,.08,vUv.y),1.);}')); lamp.position.set(2.2, 14, 4.2); lamp.target.position.set(2.18, 1.2, 3.4); beam.position.set(2.18, 7.3, 3.5); scene.add(lamp, lamp.target, beam); let lit = 0;
  return { scene, cam, offset: () => off, size(w, h) { tall = w < h * .9; off = tall ? [0, .27] : [-.255, .02]; cam.fov = tall ? 38 : 32; was = -1; },
    frame(p, t, dt, ptr) { const q = clamp(p * 1.08 + .04); lit = mix(lit, smooth(.8, .92, q), 1 - Math.exp(-dt * 3.2)); st.key.intensity = 1150 * (1 - .84 * lit); st.amb.intensity = .25 * (1 - .6 * lit); scene.environmentIntensity = .65 * (1 - .74 * lit); lamp.intensity = 620 * lit; beam.material.uniforms.k.value = lit; const moved = q < .75 || Math.abs(p - was) > 1e-5; if (moved) { was = p; st.key.shadow.needsUpdate = back.instanceMatrix.needsUpdate = base.instanceMatrix.needsUpdate = true; }   // once every seat has landed, only a scroll moves them
      if (moved) for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) { const i = r * n + k, red = i === mine, H = a => rnd(i, a), land = red ? .5 : H(1) * .16 + .2 + (n - r) * .012, f = 1 - smooth(land, land + .3, q), at = red ? .82 : .6 + r * .012 + Math.abs(k - 4.5) * .012, o = smooth(at, at + .16, q), x = (k - 4.5) * 1.22 + (k < 5 ? -.35 : .35), sway = f * Math.sin(t * .6 + i) * .4;
        v.set(x + H(2) * f * 13 + f * (tall ? 0 : 1.5), r * .3 + f * (4.6 + H(4) * 9) + sway + (red ? o * .28 : 0) + (red ? 0 : Math.exp(-((Math.hypot(k - 6, r - 3) - (q - .72) * 34) ** 2) * .55) * .85 * smooth(.7, .74, q)), -(r - 5) * 1.75 + H(3) * f * 15); Q1.setFromEuler(E1.set(H(5) * f * 9 + f * t * .1, H(6) * f * 9 + f * t * .13, H(7) * f * 6)); G.compose(v, Q1, s1);
        Q1.setFromAxisAngle(ax, -.16); back.setMatrixAt(i, M.compose(v.set(0, .72, -.42), Q1, s1).premultiply(G)); const a = (1 - o) * 1.35; Q1.setFromAxisAngle(ax, -a); base.setMatrixAt(i, M.compose(v.set(0, .2 + Math.sin(a) * .38, -.3 + Math.cos(a) * .4), Q1, s1).premultiply(G)); }
      const e = smooth(.1, 1, p), y = (1 - e) * .5 - .32 + ptr.sx * .06, z = tall ? 29 : 24.5; cam.position.set(Math.sin(y) * z, mix(6.5, 9.4, e) + ptr.sy * .4, Math.cos(y) * z); cam.lookAt(0, mix(3, 1.1, e), 0); cam.updateProjectionMatrix(); } };
}

/* ---------- 7. 2019: a crumpled ball that opens into a poster ---------- */
export function crumple(el, gl) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, .1, 80), W = 4.3, H = 5.6, nx = 46, ny = 60, sun = new THREE.DirectionalLight('#fff', 3.5), R = (i, a) => rnd(i, a) + .5; sun.position.set(-6, 5, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 22 }); sun.shadow.bias = -.002; sun.shadow.normalBias = .03; sun.shadow.radius = 4; scene.add(sun, new THREE.HemisphereLight('#fff', '#666', .55));
  const c = document.createElement('canvas'), g = c.getContext('2d'), w = c.width = 1100, h = c.height = 1432, map = new THREE.CanvasTexture(c); map.anisotropy = 8;
  const paint = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); const T = ['How', 'Unpredict-', 'able are', 'You?']; let s = 260; g.font = `${s}px Dela`; s *= w * .86 / Math.max(...T.map(l => g.measureText(l).width)); g.font = `${s}px Dela`; T.forEach((l, i) => { const y = 240 + i * s * 1.12; g.fillStyle = '#000'; if (i === 1) { g.fillStyle = RED; g.fillText('Un', 76, y); const m = g.measureText('Un').width; g.fillStyle = '#000'; g.fillText('predict-', 76 + m, y); } else g.fillText(l, 76, y); }); g.font = '600 52px Bric'; g.fillText('TEDxSCEM, 28 July 2019', 80, h - 156); g.fillText('Nethravathi Auditorium', 80, h - 90); map.needsUpdate = true; gl.initTexture(map); };
  Promise.all(['100px Dela', '600 50px Bric'].map(f => document.fonts.load(f))).then(paint, paint);
  const G = new THREE.PlaneGeometry(W, H, nx, ny), P = G.attributes.position, uv = G.attributes.uv, n = P.count, flat = new Float32Array(n * 3), crease = new Float32Array(n), ball = new Float32Array(n * 3), v = V3();
  const folds = Array.from({ length: 34 }, (_, i) => { const a = R(i, 1) * 6.283, z = R(i, 2) * 2 - 1, r = Math.sqrt(1 - z * z); return [V3(Math.cos(a) * r, Math.sin(a) * r, z), i < 12 ? .95 : mix(.95, .72, i / 34)]; });
  for (let i = 0; i < n; i++) { let x = P.getX(i), y = P.getY(i); if (Math.abs(x) < W / 2 - .01 && Math.abs(y) < H / 2 - .01) { x += rnd(i, 3) * W / nx * .8; y += rnd(i, 4) * H / ny * .8; } uv.setXY(i, x / W + .5, y / H + .5); flat.set([x, y, 0], i * 3);
    let k = 0; for (let j = 0; j < 22; j++) { const a = R(j, 5) * 6.283, l = Math.cos(a) * x + Math.sin(a) * y - rnd(j, 6) * 4.4; k += (j % 2 ? 1 : -1) * Math.abs(l) * .085; } crease[i] = k;
    v.set(x, y, k * .8); for (let s = 0; s < 2; s++) for (const [q, r] of folds) { const d = v.dot(q); if (d > r) v.addScaledVector(q, -2 * (d - r)); } ball.set([v.x, v.y, v.z], i * 3); }
  let mean = 0; crease.forEach(k => mean += k / n); crease.forEach((k, i) => crease[i] = k - mean); P.setUsage(THREE.DynamicDrawUsage);
  const m = new THREE.Mesh(G, new THREE.MeshStandardMaterial({ map, roughness: .92, side: THREE.DoubleSide, flatShading: true, shadowSide: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; const o = new THREE.Group(); o.add(m); scene.add(o); let dist = 14, off = [0, 0], was = -1;
  return { scene, cam, offset: () => off, size(w, h, a) { const t = Math.tan(14 * D), asp = w / h; dist = Math.max(6.1 / ((a.y1 - a.y0) / h), 5.0 / ((a.x1 - a.x0) / w * asp)) / 2 / t; off = [.5 - (a.x0 + a.x1) / 2 / w, .5 - (a.y0 + a.y1) / 2 / h]; },
    frame(p, t, dt, ptr) { const a = smooth(.08, .62, p), k = 1 - Math.pow(1 - a, 1.6), z = mix(1, .42, smooth(.35, .9, p));
      if (a + z !== was) { was = a + z; for (let i = 0, j = 0; i < n; i++, j += 3) { const c = crease[i] * z; P.array[j] = mix(ball[j], flat[j], k); P.array[j + 1] = mix(ball[j + 1], flat[j + 1], k); P.array[j + 2] = mix(ball[j + 2], c, k) + Math.sin(k * Math.PI) * crease[i] * .9; } P.needsUpdate = true; }
      const r = 1 - k; o.rotation.set(r * 3.4 * (1 - p) + ptr.sy * -.12, r * 5 * (.6 - p) - .12 + ptr.sx * .25, r * 1.6 - .035 + Math.sin(t * .6) * .01); o.position.y = Math.sin(t * .8) * .04; cam.position.set(0, 0, dist); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); } };
}

/* ---------- 8. HELLO, to push around ---------- */
export function hello(el, gl) {
  const st = studio(gl, { floor: RED, wall: RED, wallZ: -3, power: 1350, size: 2048 }), { scene } = st, cam = new THREE.PerspectiveCamera(2 * Math.atan(5 / 26) / D, 1, 1, 90), white = gloss('#f6f6f6'), ps = [...'LET’STALK'].map((c, i) => new Piece(c, white, scene, i)), one = [...ps.slice(0, 5), null, ...ps.slice(5)], hand = { x: 0, y: 99, vx: 0, vy: 0 }; st.floor.visible = false; st.wall.material = new THREE.ShadowMaterial({ color: '#4a0010', opacity: .5 }); const flat = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(.92157,0.,.15686,1.);}' })); flat.frustumCulled = false; flat.renderOrder = -9; scene.add(flat); let H = 10, X = 9;
  return { scene, cam, flow: true, loose: true, box: el.querySelector('.hi'), size(w, h) { const asp = w / h, two = w < h * .9, W = two ? Math.max(row(ps.slice(0, 5), 1.3, .2), row(ps.slice(5), -1.3, .2)) : row(one, 0, .2), b = this.box, big = Math.max(1, W / 12.5), r = b.getBoundingClientRect(), e = el.getBoundingClientRect(); H = Math.max((W + 1.8) / asp, (two ? 5.6 : 3) / (r.height / h)); X = H / 2 * asp; cam.position.z = 26 * H / 10; cam.far = cam.position.z + 40; this.k = (r.top + r.height / 2 - e.top) / h; this.eh = e.height / h; ps[3].home.y += (ps[0].L.h - ps[3].L.h) / 2; ps.forEach(o => o.new = true); st.key.position.set(-5 * big, 11 * big, 15 * big); st.key.shadow.camera.far = 44 * big; st.key.intensity = 1350 * big * big; },
    offset() { return [0, this.dy || 0]; },
    frame(p, t, dt, ptr) { const top = 1 - p * (this.eh + 1); this.dy = -(top + this.k - .5); const pp = { x: ptr.x, y: ptr.y - this.dy * 2, on: ptr.on }, inn = clamp((1 - top - this.k) * 1.6);
      ps.forEach((o, i) => { const k = smooth(i * .045, i * .045 + .45, inn); o.to.copy(o.home); o.to.y += (1 - k) * -(4 + i); o.to.z = (1 - k) * 4; o.qt.setFromEuler(E1.set((1 - k) * 2, (1 - k) * (i % 2 ? 2 : -2) + Math.sin(t * .8 + i) * .06, (1 - k) * rnd(i, 1))); }); move(ps, dt, 55, pointer(pp, cam, H, X, hand, dt), 0); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); } };
}
