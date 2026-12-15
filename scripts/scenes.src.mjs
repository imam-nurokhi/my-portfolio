// Decorative three.js scenes for public/index.html, bundled by `npm run scenes`
// into public/js/scenes.js (a classic script, so it also works from file://).
//   hero:  a slowly turning network of "systems", hubs coloured by release gate,
//          with packets travelling along the links.
//   globe: a dotted globe with arcs from Jakarta to the remote time zones.
// Every scene: no WebGL -> data-state="fallback"; reduced motion -> one still
// frame; paused while off screen or in a background tab.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, BufferGeometry, BufferAttribute,
  Points, PointsMaterial, LineSegments, LineBasicMaterial, LineLoop, Line, CanvasTexture,
  Color, Vector3, QuadraticBezierCurve3, AdditiveBlending, NormalBlending,
} from "three";

const root = document.documentElement;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 640px)").matches;
const pointer = { x: 0, y: 0 };
addEventListener("pointermove", (e) => {
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = (e.clientY / innerHeight) * 2 - 1;
}, { passive: true });

const isDark = () => root.getAttribute("data-theme") === "dark";
const cssColor = (name) => new Color(getComputedStyle(root).getPropertyValue(name).trim() || "#274A78");

function webglOK() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch {
    return false;
  }
}

let dotTexture;
function dot() {
  if (dotTexture) return dotTexture;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,.9)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return (dotTexture = new CanvasTexture(c));
}

const points = (positions, colors, size, opts = {}) => {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(positions, 3));
  if (colors) geo.setAttribute("color", new BufferAttribute(colors, 3));
  const mat = new PointsMaterial({
    size, map: dot(), transparent: true, depthWrite: false, vertexColors: !!colors,
    sizeAttenuation: true, opacity: 1, alphaTest: 0.01, ...opts,
  });
  return new Points(geo, mat);
};

function fibonacciSphere(n, r, jitter = 0) {
  const out = [];
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const rad = Math.sqrt(1 - y * y);
    const t = g * i;
    const k = r * (1 + (jitter ? (Math.sin(i * 12.9898) * 43758.5453 % 1) * jitter : 0));
    out.push(new Vector3(Math.cos(t) * rad * k, y * k, Math.sin(t) * rad * k));
  }
  return out;
}

// ---------- shared runner ----------

function mount(canvas, build) {
  if (!webglOK()) {
    canvas.dataset.state = "fallback";
    return;
  }
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  } catch {
    canvas.dataset.state = "fallback";
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0, 9);
  const s = build(scene, camera);

  let visible = true, running = false, last = 0, t = 0;
  const draw = () => renderer.render(scene, camera);
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    s.resize?.(w, h, camera);
    if (!running) draw();
  };
  const theme = () => {
    s.theme?.(isDark());
    canvas.dataset.theme = isDark() ? "dark" : "light";
    if (!running) draw();
  };
  const frame = (now) => {
    if (!running) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    t += dt;
    s.update(t, dt);
    draw();
    requestAnimationFrame(frame);
  };
  const setRunning = () => {
    const want = !reduce && visible && !document.hidden;
    canvas.dataset.running = want ? "1" : "0";
    if (want && !running) {
      running = true;
      last = 0;
      requestAnimationFrame(frame);
    } else if (!want) running = false;
  };

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver((e) => {
    visible = e[0].isIntersecting;
    setRunning();
  }).observe(canvas);
  document.addEventListener("visibilitychange", setRunning);
  new MutationObserver(theme).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  resize();
  theme();
  s.update(reduce ? 2.5 : 0, 0);
  draw();
  canvas.dataset.anim = reduce ? "0" : "1";
  canvas.dataset.state = "ready";
  canvas.closest("[data-3d]")?.classList.add("has-3d");
  setRunning();
}

// ---------- hero: network of systems ----------

function heroScene(scene) {
  const world = new Group();
  scene.add(world);
  const R = 2.75;
  const N = small ? 110 : 170;
  const nodes = fibonacciSphere(N, R, 0.12);

  // links: each node to its 3 nearest neighbours
  const edges = [];
  const seen = new Set();
  nodes.forEach((a, i) => {
    nodes
      .map((b, j) => [j, a.distanceToSquared(b)])
      .filter(([j]) => j !== i)
      .sort((p, q) => p[1] - q[1])
      .slice(0, 3)
      .forEach(([j]) => {
        const key = i < j ? `${i}-${j}` : `${j}-${i}`;
        if (!seen.has(key)) { seen.add(key); edges.push([i, j]); }
      });
  });
  const adj = nodes.map(() => []);
  edges.forEach(([a, b], k) => { adj[a].push(k); adj[b].push(k); });

  const linePos = new Float32Array(edges.length * 6);
  edges.forEach(([a, b], k) => {
    nodes[a].toArray(linePos, k * 6);
    nodes[b].toArray(linePos, k * 6 + 3);
  });
  const lineGeo = new BufferGeometry();
  lineGeo.setAttribute("position", new BufferAttribute(linePos, 3));
  const lineMat = new LineBasicMaterial({ transparent: true, depthWrite: false });
  world.add(new LineSegments(lineGeo, lineMat));

  // nodes, a few of them hubs in the release-gate colours
  const gates = ["--g0", "--g1", "--g2", "--g3", "--g4"];
  const hubIdx = nodes.map((_, i) => i).filter((i) => i % 9 === 4);
  const nodePos = new Float32Array(N * 3);
  nodes.forEach((v, i) => v.toArray(nodePos, i * 3));
  const nodePts = points(nodePos, null, 0.085, { transparent: true });
  world.add(nodePts);
  const hubPos = new Float32Array(hubIdx.length * 3);
  const hubCol = new Float32Array(hubIdx.length * 3);
  hubIdx.forEach((n, i) => nodes[n].toArray(hubPos, i * 3));
  const hubPts = points(hubPos, hubCol, 0.2);
  world.add(hubPts);

  // orbit rings with a satellite each
  const rings = [];
  [[3.35, 0.35, 0.2], [3.75, -0.55, 0.9], [4.15, 0.95, -0.4]].forEach(([r, rx, rz], i) => {
    const seg = 160, pos = new Float32Array(seg * 3);
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      pos.set([Math.cos(a) * r, 0, Math.sin(a) * r], k * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    const loop = new LineLoop(g, new LineBasicMaterial({ transparent: true, depthWrite: false }));
    const pivot = new Group();
    pivot.rotation.set(rx, 0, rz);
    pivot.add(loop);
    const sat = points(new Float32Array(3), null, 0.22, { blending: AdditiveBlending });
    pivot.add(sat);
    world.add(pivot);
    rings.push({ loop, sat, r, speed: 0.22 + i * 0.07, phase: i * 2.1 });
  });

  // packets travelling along links
  const P = small ? 14 : 26;
  const packets = Array.from({ length: P }, (_, i) => ({ e: (i * 37) % edges.length, dir: 1, u: (i % 10) / 10, speed: 0.6 + (i % 5) * 0.18 }));
  const pktPos = new Float32Array(P * 3);
  const pktCol = new Float32Array(P * 3);
  const pktPts = points(pktPos, pktCol, 0.17, { blending: AdditiveBlending });
  world.add(pktPts);
  const tmp = new Vector3();

  const theme = (dark) => {
    const ink = cssColor("--ink"), acc = cssColor("--accent");
    lineMat.color.copy(acc);
    lineMat.opacity = dark ? 0.34 : 0.28;
    nodePts.material.color.copy(dark ? acc : ink);
    nodePts.material.opacity = dark ? 0.9 : 0.75;
    hubIdx.forEach((_, i) => cssColor(gates[i % gates.length]).toArray(hubCol, i * 3));
    hubPts.geometry.attributes.color.needsUpdate = true;
    packets.forEach((_, i) => cssColor(gates[(i + 1) % gates.length]).toArray(pktCol, i * 3));
    pktPts.geometry.attributes.color.needsUpdate = true;
    rings.forEach(({ loop, sat }, i) => {
      loop.material.color.copy(acc);
      loop.material.opacity = dark ? 0.24 : 0.2;
      sat.material.color.copy(cssColor(gates[(i * 2) % gates.length]));
    });
    // additive glow washes out on the light background
    pktPts.material.blending = dark ? AdditiveBlending : NormalBlending;
    pktPts.material.needsUpdate = true;
  };

  let tiltX = 0, tiltY = 0;
  const update = (t, dt) => {
    world.rotation.y = t * 0.09;
    tiltX += (pointer.y * 0.25 - tiltX) * Math.min(1, dt * 2.5);
    tiltY += (pointer.x * 0.35 - tiltY) * Math.min(1, dt * 2.5);
    world.rotation.x = 0.18 + tiltX;
    world.rotation.z = tiltY * 0.3;
    world.position.y = Math.sin(t * 0.6) * 0.08;

    packets.forEach((p, i) => {
      p.u += dt * p.speed;
      if (p.u >= 1) {
        const [a, b] = edges[p.e];
        const end = p.dir > 0 ? b : a;
        const next = adj[end][(i + Math.floor(t * 7)) % adj[end].length];
        p.e = next;
        p.dir = edges[next][0] === end ? 1 : -1;
        p.u = 0;
      }
      const [a, b] = edges[p.e];
      const [from, to] = p.dir > 0 ? [nodes[a], nodes[b]] : [nodes[b], nodes[a]];
      tmp.copy(from).lerp(to, p.u).toArray(pktPos, i * 3);
    });
    pktPts.geometry.attributes.position.needsUpdate = true;

    rings.forEach(({ sat, r, speed, phase }) => {
      const a = t * speed + phase;
      sat.geometry.attributes.position.array.set([Math.cos(a) * r, 0, Math.sin(a) * r]);
      sat.geometry.attributes.position.needsUpdate = true;
    });
  };

  const resize = (w, h, camera) => {
    // keep the whole network in view whatever the canvas shape
    camera.position.z = w / h < 0.9 ? 11.5 : 10;
  };

  return { update, theme, resize };
}

// ---------- contact: globe with remote time zones ----------

const toVec = (lat, lon, r) => {
  const phi = ((90 - lat) * Math.PI) / 180, th = ((lon + 180) * Math.PI) / 180;
  return new Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
};

function globeScene(scene) {
  const R = 2.3;
  const globe = new Group();
  const tilt = new Group();
  tilt.add(globe);
  scene.add(tilt);

  const sphere = fibonacciSphere(small ? 900 : 1800, R);
  const pos = new Float32Array(sphere.length * 3);
  sphere.forEach((v, i) => v.toArray(pos, i * 3));
  globe.add(points(pos, null, 0.05, { color: 0xb3c8e0, opacity: 0.7 }));

  // a few latitude lines
  [-60, -30, 0, 30, 60].forEach((lat) => {
    const seg = 120, p = new Float32Array(seg * 3);
    for (let k = 0; k < seg; k++) toVec(lat, (k / seg) * 360 - 180, R * 1.002).toArray(p, k * 3);
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(p, 3));
    globe.add(new LineLoop(g, new LineBasicMaterial({ color: 0xb3c8e0, transparent: true, opacity: lat === 0 ? 0.22 : 0.1 })));
  });

  // rim: a circle that always faces the camera
  const rimPos = new Float32Array(180 * 3);
  for (let k = 0; k < 180; k++) { const a = (k / 180) * Math.PI * 2; rimPos.set([Math.cos(a) * R * 1.01, Math.sin(a) * R * 1.01, 0], k * 3); }
  const rimGeo = new BufferGeometry();
  rimGeo.setAttribute("position", new BufferAttribute(rimPos, 3));
  scene.add(new LineLoop(rimGeo, new LineBasicMaterial({ color: 0xb3c8e0, transparent: true, opacity: 0.35 })));

  const home = { lat: -6.2, lon: 106.8 };
  const places = [
    [3.14, 101.69], [1.35, 103.82], [14.6, 121.0], [35.68, 139.69], [-33.87, 151.21], [-36.85, 174.76], [37.77, -122.42],
  ];
  const homeV = toVec(home.lat, home.lon, R);
  const arcs = places.map(([lat, lon], i) => {
    const to = toVec(lat, lon, R);
    const mid = homeV.clone().add(to).multiplyScalar(0.5);
    mid.setLength(R + 0.15 + homeV.distanceTo(to) * 0.28);
    const curve = new QuadraticBezierCurve3(homeV, mid, to);
    const pts = curve.getPoints(64);
    const g = new BufferGeometry().setFromPoints(pts);
    const line = new Line(g, new LineBasicMaterial({ color: i < 6 ? 0x7fd3a8 : 0xb3c8e0, transparent: true, opacity: 0.75 }));
    globe.add(line);
    const end = points(new Float32Array(to.toArray()), null, 0.13, { color: 0xb3c8e0 });
    globe.add(end);
    const spark = points(new Float32Array(3), null, 0.16, { color: 0xffffff, blending: AdditiveBlending });
    globe.add(spark);
    return { line, pts, spark, delay: i * 0.55 };
  });

  const homePt = points(new Float32Array(homeV.toArray()), null, 0.26, { color: 0x7fd3a8, blending: AdditiveBlending });
  const pulse = points(new Float32Array(homeV.toArray()), null, 0.5, { color: 0x7fd3a8, blending: AdditiveBlending });
  globe.add(homePt, pulse);

  // face Jakarta towards the viewer, slightly from the south-east
  const face = Math.atan2(homeV.x, homeV.z);
  globe.rotation.y = -face - 0.35;
  tilt.rotation.x = -0.12;

  let tx = 0, ty = 0;
  const update = (t, dt) => {
    globe.rotation.y = -face - 0.35 + Math.sin(t * 0.12) * 0.55;
    tx += (pointer.y * 0.15 - tx) * Math.min(1, dt * 2);
    ty += (pointer.x * 0.2 - ty) * Math.min(1, dt * 2);
    tilt.rotation.x = -0.12 + tx;
    tilt.rotation.z = ty * 0.4;

    const k = (t * 0.6) % 1;
    pulse.material.size = 0.3 + k * 0.6;
    pulse.material.opacity = 1 - k;

    arcs.forEach((a) => {
      const u = ((t * 0.32 - a.delay * 0.1) % 1.6 + 1.6) % 1.6; // 0..1 travel, then rest
      const shown = Math.max(2, Math.min(65, Math.floor(Math.min(u, 1) * 65)));
      a.line.geometry.setDrawRange(0, reduce ? 65 : shown);
      const p = a.pts[Math.min(64, Math.floor(Math.min(u, 1) * 64))];
      a.spark.geometry.attributes.position.array.set([p.x, p.y, p.z]);
      a.spark.geometry.attributes.position.needsUpdate = true;
      a.spark.material.opacity = u <= 1 ? 1 : 0;
    });
  };
  const resize = (w, h, camera) => { camera.position.z = w / h < 0.9 ? 12 : 10; };
  return { update, resize };
}

const SCENES = { hero: heroScene, globe: globeScene };
document.querySelectorAll("canvas[data-scene]").forEach((c) => {
  const build = SCENES[c.dataset.scene];
  if (build) mount(c, build);
});
