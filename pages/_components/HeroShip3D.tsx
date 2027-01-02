import * as stylex from "@stylexjs/stylex";
import * as THREE from "three";
import { sx } from "./sx.ts";

// Mast tip coordinates ported directly from video/elmofire_ship.blood.
const FORE_X = 1.08;
const FORE_TOP = 3.08;
const MAIN_X = -0.08;
const MAIN_TOP = 3.82;
const MIZZEN_X = -1.24;
const MIZZEN_TOP = 2.9;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function hash1(seed: number): number {
  let x = (seed | 0) ^ 0x2c1b3c6d;
  x = Math.imul(x, 0x297a2d39);
  x = (x ^ (x >>> 15)) >>> 0;
  return x / 4294967295;
}

function hashSigned(seed: number): number {
  return hash1(seed) * 2 - 1;
}

function addTube(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  r0: number,
  r1: number,
  mat: THREE.Material,
  segments = 10,
) {
  const dir = b.clone().sub(a);
  const len = dir.length();
  if (len < 1e-4) return;
  const geo = new THREE.CylinderGeometry(r1, r0, len, segments, 1);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
  group.add(mesh);
}

function addCable(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  sag: number,
  radius: number,
  mat: THREE.Material,
  steps = 10,
) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = a.clone().lerp(b, t);
    p.y -= sag * 4 * t * (1 - t);
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, steps, radius, 6, false);
  group.add(new THREE.Mesh(geo, mat));
}

function buildHull(mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const stations = 24;
  const profilePts = 7;
  const rings: THREE.Vector3[][] = [];

  for (let i = 0; i < stations; i++) {
    const u = i / (stations - 1);
    const x = -2.15 + u * 4.55;
    const beamCurve = Math.sin(u * Math.PI);
    const bowTaper = u > 0.72 ? 1 - ((u - 0.72) / 0.28) * 0.88 : 1;
    const sternTaper = u < 0.16 ? 0.56 + (u / 0.16) * 0.44 : 1;
    const halfW = Math.max(0.035, 0.76 * Math.pow(beamCurve, 0.58) * bowTaper * sternTaper);
    const sheer = 0.62 + 0.34 * Math.pow(1 - u, 2.4) + 0.28 * Math.pow(u, 2.6);
    const keelY = -0.14 + 0.16 * Math.pow(u, 3) + 0.08 * Math.pow(1 - u, 3);

    rings.push([
      V(x, keelY, 0),
      V(x, keelY + (sheer - keelY) * 0.36, halfW * 0.78),
      V(x, sheer, halfW),
      V(x, sheer - 0.07, halfW * 0.86),
      V(x, sheer - 0.07, -halfW * 0.86),
      V(x, sheer, -halfW),
      V(x, keelY + (sheer - keelY) * 0.36, -halfW * 0.78),
    ]);
  }

  const pos: number[] = [];
  const pushQuad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    pos.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  };

  for (let i = 0; i < stations - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    for (let j = 0; j < profilePts; j++) {
      const jn = (j + 1) % profilePts;
      pushQuad(r0[j], r1[j], r1[jn], r0[jn]);
    }
  }
  const s0 = rings[0];
  pushQuad(s0[0], s0[6], s0[5], s0[1]);
  pushQuad(s0[1], s0[5], s0[4], s0[2]);
  const b0 = rings[stations - 1];
  pushQuad(b0[0], b0[1], b0[5], b0[6]);

  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  hullGeo.computeVertexNormals();
  group.add(new THREE.Mesh(hullGeo, mat));

  // Stern cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.87, 0.4, 0.88), mat);
  cabin.position.set(-1.615, 0.76, 0);
  group.add(cabin);

  // Keel & bowsprit
  addTube(group, V(-2.0, -0.1, 0), V(2.2, -0.02, 0), 0.06, 0.05, mat, 10);
  addTube(group, V(1.75, 0.72, 0), V(3.26, 1.34, 0), 0.06, 0.022, mat, 12);

  // Gunwale rails
  for (const side of [-1, 1]) {
    addCable(group, V(-2.05, 0.96, side * 0.46), V(0, 0.66, side * 0.74), 0.03, 0.024, mat, 10);
    addCable(group, V(0, 0.66, side * 0.74), V(2.24, 0.88, side * 0.14), 0.03, 0.024, mat, 10);
  }
  return group;
}

function buildRigging(mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();

  // Three tapered masts
  addTube(group, V(FORE_X, 0.48, 0), V(FORE_X, FORE_TOP, 0), 0.064, 0.025, mat, 12);
  addTube(group, V(MAIN_X, 0.46, 0), V(MAIN_X, MAIN_TOP, 0), 0.082, 0.028, mat, 14);
  addTube(group, V(MIZZEN_X, 0.62, 0), V(MIZZEN_X, MIZZEN_TOP, 0), 0.058, 0.023, mat, 12);

  // Lightning finials
  addTube(group, V(FORE_X, FORE_TOP - 0.18, 0), V(FORE_X, FORE_TOP + 0.1, 0), 0.038, 0.01, mat, 10);
  addTube(group, V(MAIN_X, MAIN_TOP - 0.22, 0), V(MAIN_X, MAIN_TOP + 0.12, 0), 0.048, 0.012, mat, 10);
  addTube(group, V(MIZZEN_X, MIZZEN_TOP - 0.18, 0), V(MIZZEN_X, MIZZEN_TOP + 0.1, 0), 0.036, 0.01, mat, 10);

  // Yardarms
  addTube(group, V(FORE_X + 0.06, 2.48, -0.58), V(FORE_X - 0.06, 2.48, 0.58), 0.022, 0.022, mat, 8);
  addTube(group, V(FORE_X + 0.05, 1.38, -0.66), V(FORE_X - 0.05, 1.38, 0.66), 0.024, 0.024, mat, 8);
  addTube(group, V(MAIN_X + 0.08, 3.14, -0.78), V(MAIN_X - 0.08, 3.14, 0.78), 0.026, 0.026, mat, 8);
  addTube(group, V(MAIN_X + 0.07, 1.48, -0.88), V(MAIN_X - 0.07, 1.48, 0.88), 0.028, 0.028, mat, 8);
  addTube(group, V(MIZZEN_X + 0.05, 2.4, -0.5), V(MIZZEN_X - 0.05, 2.4, 0.5), 0.02, 0.02, mat, 8);
  addTube(group, V(MIZZEN_X + 0.05, 1.36, -0.56), V(MIZZEN_X - 0.05, 1.36, 0.56), 0.022, 0.022, mat, 8);

  // Standing rigging stays
  addCable(group, V(3.2, 1.32, 0), V(FORE_X, FORE_TOP - 0.14, 0), 0.06, 0.01, mat, 10);
  addCable(group, V(2.55, 1.06, 0), V(FORE_X, 2.5, 0), 0.05, 0.01, mat, 10);
  addCable(group, V(FORE_X, FORE_TOP - 0.12, 0), V(MAIN_X, MAIN_TOP - 0.16, 0), 0.05, 0.01, mat, 10);
  addCable(group, V(MAIN_X, MAIN_TOP - 0.16, 0), V(MIZZEN_X, MIZZEN_TOP - 0.12, 0), 0.05, 0.01, mat, 10);
  addCable(group, V(MIZZEN_X, MIZZEN_TOP - 0.12, 0), V(-2.06, 0.96, 0), 0.06, 0.01, mat, 10);

  for (const side of [-1, 1]) {
    addCable(group, V(FORE_X, 2.48, 0), V(FORE_X - 0.12, 0.68, side * 0.56), 0.02, 0.008, mat, 8);
    addCable(group, V(MAIN_X, 3.14, 0), V(MAIN_X - 0.15, 0.66, side * 0.7), 0.02, 0.008, mat, 8);
    addCable(group, V(MIZZEN_X, 2.4, 0), V(MIZZEN_X - 0.1, 0.74, side * 0.5), 0.02, 0.008, mat, 8);
  }
  return group;
}

function makeBillowSail(
  mastX: number,
  y0: number,
  y1: number,
  halfSpanZ: number,
  billowX: number,
  leanX: number,
  yawZ: number,
  mat: THREE.Material,
): THREE.Mesh {
  const nu = 18;
  const nv = 18;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= nv; iv++) {
    const tv = iv / nv;
    const taper = 1 - 0.16 * tv;
    for (let iu = 0; iu <= nu; iu++) {
      const tu = iu / nu;
      const s = (tu - 0.5) * 2;
      const z = s * halfSpanZ * taper;
      const belly = Math.sin(tu * Math.PI) * Math.sin(tv * Math.PI);
      const x = mastX + 0.1 + leanX * tv + billowX * Math.pow(Math.max(0, belly), 0.75) - yawZ * s;
      const y = y0 + (y1 - y0) * tv + 0.07 * (1 - s * s) * (1 - tv);
      positions.push(x, y, z);
    }
  }
  for (let iv = 0; iv < nv; iv++) {
    for (let iu = 0; iu < nu; iu++) {
      const a = iv * (nu + 1) + iu;
      const b = a + 1;
      const c = a + (nu + 1) + 1;
      const d = a + (nu + 1);
      indices.push(a, b, c, a, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}

function makeJibSail(mat: THREE.Material): THREE.Mesh {
  const nu = 14;
  const nv = 14;
  const aPt = V(3.04, 1.28, 0);
  const bPt = V(FORE_X + 0.18, 1.26, 0);
  const cPt = V(FORE_X + 0.08, FORE_TOP - 0.34, 0);
  const positions: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= nv; iv++) {
    const tv = iv / nv;
    for (let iu = 0; iu <= nu; iu++) {
      const tu = iu / nu;
      const base = aPt.clone().lerp(bPt, tu);
      const p = base.lerp(cPt, tv);
      const puff = Math.sin(tu * Math.PI) * Math.sin(tv * Math.PI) * (1 - tv * 0.45);
      positions.push(p.x + 0.1 * puff, p.y, p.z + 0.28 * puff);
    }
  }
  for (let iv = 0; iv < nv; iv++) {
    for (let iu = 0; iu < nu; iu++) {
      const a = iv * (nu + 1) + iu;
      const b = a + 1;
      const c = a + (nu + 1) + 1;
      const d = a + (nu + 1);
      indices.push(a, d, c, a, c, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}

function buildSails(mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.add(makeJibSail(mat));
  group.add(makeBillowSail(FORE_X, 1.38, 2.48, 0.56, 0.44, 0.06, 0.08, mat));
  group.add(makeBillowSail(MAIN_X, 1.48, 3.14, 0.76, 0.6, 0.08, 0.12, mat));
  group.add(makeBillowSail(MIZZEN_X, 1.36, 2.4, 0.48, 0.38, 0.05, 0.08, mat));
  return group;
}

function pushLightningSegments(
  out: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  steps: number,
  jitter: number,
  seed: number,
  branch: boolean,
) {
  let prev = a.clone();
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const base = a.clone().lerp(b, t);
    const env = Math.sin(t * Math.PI);
    const s = seed + i * 97;
    const next =
      i === steps
        ? b.clone()
        : V(
            base.x + hashSigned(s + 1) * jitter * env,
            base.y + hashSigned(s + 2) * jitter * env,
            base.z + hashSigned(s + 3) * jitter * env,
          );
    out.push(prev.x, prev.y, prev.z, next.x, next.y, next.z);
    if (branch && (i === 3 || i === 6)) {
      const forkDir = V(
        hashSigned(s + 11) * 0.34,
        0.22 + hash1(s + 12) * 0.32,
        hashSigned(s + 13) * 0.34,
      );
      const p1 = next
        .clone()
        .addScaledVector(forkDir, 0.45)
        .add(V(hashSigned(s + 17) * 0.05, 0.04, hashSigned(s + 18) * 0.05));
      const p2 = next.clone().add(forkDir);
      out.push(next.x, next.y, next.z, p1.x, p1.y, p1.z);
      out.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
    prev = next;
  }
}

function pushMastField(out: number[], tip: THREE.Vector3, scale: number, variant: number) {
  const dirs = [V(0, 1, 0), V(0, -0.5, 0), V(1, 0, 0), V(-1, 0, 0), V(0, 0, 1), V(0, 0, -1)];
  for (let i = 0; i < dirs.length; i++) {
    const s = variant * 131 + i * 19;
    const len = (0.24 + 0.14 * hash1(s)) * scale;
    const end = tip.clone().addScaledVector(dirs[i], len);
    out.push(tip.x, tip.y, tip.z, end.x, end.y, end.z);
  }
  for (let loopI = 0; loopI < 6; loopI++) {
    const s = variant * 409 + loopI * 53;
    const ang = (loopI / 6) * Math.PI * 2 + hash1(s) * 0.45;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const rad = (0.34 + 0.22 * hash1(s + 1)) * scale;
    const lift = (0.22 + 0.16 * hash1(s + 2)) * scale;
    const drop = (-0.58 - 0.34 * hash1(s + 3)) * scale;
    const pMid = tip.clone().add(V(ca * rad, lift * 0.35, sa * rad));
    const pMast = tip.clone().add(V(ca * 0.04 * scale, drop, sa * 0.04 * scale));
    pushLightningSegments(out, tip, pMid, 7, 0.055 * scale, s + 7, true);
    pushLightningSegments(out, pMid, pMast, 7, 0.06 * scale, s + 29, false);
  }
  for (let stI = 0; stI < 4; stI++) {
    const s = variant * 911 + stI * 37;
    const end = tip.clone().add(
      V(
        hashSigned(s + 1) * 0.48 * scale,
        (0.56 + 0.38 * hash1(s + 2)) * scale,
        hashSigned(s + 3) * 0.48 * scale,
      ),
    );
    pushLightningSegments(out, tip, end, 9, 0.075 * scale, s + 5, true);
  }
}

function buildElectricVariant(variant: number): THREE.BufferGeometry {
  const segs: number[] = [];
  const tFore = V(FORE_X, FORE_TOP + 0.1, 0);
  const tMain = V(MAIN_X, MAIN_TOP + 0.12, 0);
  const tMizzen = V(MIZZEN_X, MIZZEN_TOP + 0.1, 0);

  pushMastField(segs, tFore, 0.88, variant + 1);
  pushMastField(segs, tMain, 1.18, variant + 17);
  pushMastField(segs, tMizzen, 0.84, variant + 41);

  const arcFM = tFore.clone().lerp(tMain, 0.5).add(V(0, 0.36, hashSigned(variant * 71) * 0.24));
  pushLightningSegments(segs, tFore, arcFM, 8, 0.095, variant * 101 + 3, true);
  pushLightningSegments(segs, arcFM, tMain, 8, 0.095, variant * 101 + 19, false);

  const arcMM = tMain.clone().lerp(tMizzen, 0.5).add(V(0, 0.34, hashSigned(variant * 83) * 0.24));
  pushLightningSegments(segs, tMain, arcMM, 8, 0.095, variant * 137 + 5, true);
  pushLightningSegments(segs, arcMM, tMizzen, 8, 0.095, variant * 137 + 23, false);

  // Forestay plasma arc running down toward the bowsprit.
  pushLightningSegments(segs, tFore, V(3.18, 1.34, 0), 10, 0.075, variant * 193 + 9, false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(segs, 3));
  return geo;
}

function makeGlowTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(0.14, "rgba(180, 250, 255, 0.92)");
  grad.addColorStop(0.35, "rgba(3, 223, 250, 0.42)");
  grad.addColorStop(0.68, "rgba(3, 180, 220, 0.10)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mountShip3D(container: HTMLElement): () => void {
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const hero = container.closest<HTMLElement>(".ef-hero") ?? container;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch {
    // WebGL unavailable — poster image remains visible.
    return () => {};
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.48;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  Object.assign(renderer.domElement.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    display: "block",
  });
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x09111d);
  scene.fog = new THREE.FogExp2(0x09111d, 0.028);

  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 80);

  // Moonlit high-contrast materials so hull, rigging, and sails read clearly between lightning strikes
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x2a3b52,
    metalness: 0.45,
    roughness: 0.36,
    emissive: new THREE.Color(0x0a1a2e),
    emissiveIntensity: 0.55,
  });
  const riggingMat = new THREE.MeshStandardMaterial({
    color: 0x627c9c,
    metalness: 0.55,
    roughness: 0.28,
    emissive: new THREE.Color(0x10283d),
    emissiveIntensity: 0.42,
  });
  const sailMat = new THREE.MeshStandardMaterial({
    color: 0x6e8fb3,
    metalness: 0.05,
    roughness: 0.48,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0x0d3a52),
    emissiveIntensity: 0.72,
  });

  // Ship root
  const ship = new THREE.Group();
  ship.add(buildHull(hullMat));
  ship.add(buildRigging(riggingMat));
  ship.add(buildSails(sailMat));
  scene.add(ship);

  // Real-time GLSL fluid ocean: layered Gerstner waves, Fresnel reflection,
  // subsurface cyan scatter, animated micro-ripples, hull wake foam, and live lightning shimmer
  const oceanGeo = new THREE.PlaneGeometry(54, 54, 140, 140);
  oceanGeo.rotateX(-Math.PI / 2);
  const waterUniforms = {
    uTime: { value: 0 },
    uShipPos: { value: new THREE.Vector2(1.75, -0.35) },
    uStrike: { value: 0 },
    uCamPos: { value: new THREE.Vector3(1.9, 2.38, 12.6) },
    uSkyColor: { value: new THREE.Color(0x132b47) },
    uDeepColor: { value: new THREE.Color(0x040b16) },
    uShallowColor: { value: new THREE.Color(0x0b3552) },
    uFoamColor: { value: new THREE.Color(0x9be9ff) },
    uMoonDir: { value: new THREE.Vector3(-0.55, 0.42, -0.72).normalize() },
    uFogColor: { value: new THREE.Color(0x09111d) },
  };
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    transparent: true,
    depthWrite: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec2 uShipPos;
      varying vec3 vWorldPos;
      varying vec3 vBaseNormal;
      varying float vWaveHeight;
      varying float vCrest;
      varying float vWake;

      vec3 gerstner(vec2 pos, vec2 dir, float steep, float len, float speed, inout vec3 tanX, inout vec3 tanZ) {
        float k = 6.2831853 / len;
        float c = sqrt(9.8 / k) * speed;
        vec2 d = normalize(dir);
        float f = k * (dot(d, pos) - c * uTime);
        float a = steep / k;
        tanX += vec3(-d.x * d.x * steep * sin(f), d.x * steep * cos(f), -d.x * d.y * steep * sin(f));
        tanZ += vec3(-d.x * d.y * steep * sin(f), d.y * steep * cos(f), -d.y * d.y * steep * sin(f));
        return vec3(d.x * a * cos(f), a * sin(f), d.y * a * cos(f));
      }

      void main() {
        vec3 p = position;
        vec2 xz = p.xz;
        vec3 tanX = vec3(1.0, 0.0, 0.0);
        vec3 tanZ = vec3(0.0, 0.0, 1.0);
        vec3 disp = vec3(0.0);
        disp += gerstner(xz, vec2(0.86, 0.50), 0.14, 7.6, 0.58, tanX, tanZ);
        disp += gerstner(xz, vec2(-0.55, 0.84), 0.11, 4.9, 0.72, tanX, tanZ);
        disp += gerstner(xz, vec2(0.28, -0.96), 0.08, 2.9, 0.90, tanX, tanZ);
        disp += gerstner(xz, vec2(-0.92, -0.38), 0.06, 1.9, 1.08, tanX, tanZ);

        // Elongated elliptical wake ring radiating from the moving hull
        vec2 rel = (xz - uShipPos) * vec2(0.58, 1.35);
        float r = length(rel);
        float ring = sin(r * 5.8 - uTime * 3.1) * exp(-max(0.0, r - 0.85) * 0.62) * smoothstep(0.4, 1.25, r);
        disp.y += ring * 0.065;

        // Keep water slightly calmer immediately inside hull footprint
        float hullCalm = smoothstep(0.6, 2.2, r);
        p += disp * (0.42 + 0.58 * hullCalm);

        vWorldPos = (modelMatrix * vec4(p, 1.0)).xyz;
        vBaseNormal = normalize(cross(tanZ, tanX));
        vWaveHeight = p.y;
        vCrest = clamp((p.y + 0.12) * 2.1, 0.0, 1.0);
        vWake = clamp(smoothstep(1.9, 0.95, r) * smoothstep(0.38, 0.82, r) * (0.55 + 0.45 * sin(r * 9.0 - uTime * 3.6)), 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec2 uShipPos;
      uniform float uStrike;
      uniform vec3 uCamPos;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;
      uniform vec3 uMoonDir;
      uniform vec3 uFogColor;
      varying vec3 vWorldPos;
      varying vec3 vBaseNormal;
      varying float vWaveHeight;
      varying float vCrest;
      varying float vWake;

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash2(i);
        float b = hash2(i + vec2(1.0, 0.0));
        float c = hash2(i + vec2(0.0, 1.0));
        float d = hash2(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += amp * noise(p);
          p = rot * p * 2.05;
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        // Layered flowing capillary ripples for liquid micro-normals
        float e = 0.08;
        float h0 = fbm(p * 1.15 + vec2(uTime * 0.22, -uTime * 0.14)) + 0.55 * fbm(p * 2.4 - vec2(uTime * 0.31, uTime * 0.19));
        float hx = fbm((p + vec2(e, 0.0)) * 1.15 + vec2(uTime * 0.22, -uTime * 0.14)) + 0.55 * fbm((p + vec2(e, 0.0)) * 2.4 - vec2(uTime * 0.31, uTime * 0.19));
        float hz = fbm((p + vec2(0.0, e)) * 1.15 + vec2(uTime * 0.22, -uTime * 0.14)) + 0.55 * fbm((p + vec2(0.0, e)) * 2.4 - vec2(uTime * 0.31, uTime * 0.19));

        vec3 micro = vec3((h0 - hx) * 1.45, 0.0, (h0 - hz) * 1.45);
        vec3 N = normalize(vBaseNormal + micro);
        vec3 V = normalize(uCamPos - vWorldPos);
        vec3 R = reflect(-V, N);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
        fresnel = clamp(fresnel * 0.92 + 0.08, 0.0, 1.0);

        // Translucent subsurface scatter on raised wave crests
        float sss = pow(max(0.0, vCrest), 1.9) * pow(max(0.0, dot(V, -uMoonDir + N * 0.5)), 1.5);
        vec3 baseCol = mix(uDeepColor, uShallowColor, clamp(vCrest * 0.65 + sss * 0.85, 0.0, 1.0));

        // Sky reflection tint + horizon glow
        vec3 skyRefl = mix(uSkyColor * 0.85, vec3(0.16, 0.44, 0.64), clamp(R.y * 0.7 + 0.35, 0.0, 1.0));
        vec3 col = mix(baseCol, skyRefl, fresnel);

        // Crisp moonlight specular sparkle & broad satin sheen
        float specTight = pow(max(dot(R, uMoonDir), 0.0), 140.0);
        float specSoft = pow(max(dot(R, uMoonDir), 0.0), 22.0);
        col += vec3(0.68, 0.88, 1.0) * (specTight * 1.4 + specSoft * 0.28);

        // Shimmering St. Elmo cyan plasma reflection beneath the 3 masts
        float shipDist = length((p - uShipPos) * vec2(0.75, 1.05));
        float cyanPool = exp(-shipDist * shipDist * 0.14);
        float cyanSpec = pow(max(dot(N, normalize(vec3(uShipPos.x - vWorldPos.x, 3.6, uShipPos.y - vWorldPos.z) + V)), 0.0), 24.0);
        col += vec3(0.05, 0.85, 1.0) * (cyanPool * (0.16 + 0.45 * uStrike) + cyanSpec * (0.28 + 0.75 * uStrike));

        // Delicate broken foam lace along wave crests & hull wake
        float lace = smoothstep(0.54, 0.82, h0);
        float crestFoam = smoothstep(0.62, 0.92, vCrest) * lace * 0.52;
        float wakeFoam = vWake * (0.45 + 0.55 * lace) * 0.78;
        col = mix(col, uFoamColor, clamp(crestFoam + wakeFoam, 0.0, 0.78));

        // Subtle translucent edge dissolve & atmospheric horizon fog
        float distCam = length(vWorldPos - uCamPos);
        float fogAmt = 1.0 - exp(-pow(distCam * 0.036, 1.8));
        col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));
        float edgeFade = smoothstep(26.5, 14.0, length(p));
        float alpha = clamp((0.68 + fresnel * 0.28 + wakeFoam * 0.2) * edgeFade, 0.0, 0.96);

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  scene.add(ocean);

  // Electric corona lights + glow sprites on all 3 mast tips
  const glowTex = makeGlowTexture(128);
  const mastTips: Array<{ pos: THREE.Vector3; scale: number; light: THREE.PointLight; sprite: THREE.Sprite }> = [
    { pos: V(FORE_X, FORE_TOP + 0.1, 0), scale: 0.92, light: new THREE.PointLight(0x0ae6ff, 12, 16, 1.5), sprite: new THREE.Sprite() },
    { pos: V(MAIN_X, MAIN_TOP + 0.12, 0), scale: 1.24, light: new THREE.PointLight(0x16ecff, 16, 18, 1.45), sprite: new THREE.Sprite() },
    { pos: V(MIZZEN_X, MIZZEN_TOP + 0.1, 0), scale: 0.88, light: new THREE.PointLight(0x08dffa, 11, 16, 1.5), sprite: new THREE.Sprite() },
  ];
  const coreOrbGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const coreOrbMat = new THREE.MeshBasicMaterial({ color: 0xdffeff });
  const spriteMatBase = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x20ebff,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.92,
  });

  for (const tip of mastTips) {
    const orb = new THREE.Mesh(coreOrbGeo, coreOrbMat);
    orb.position.copy(tip.pos);
    orb.scale.setScalar(tip.scale);
    ship.add(orb);

    tip.light.position.copy(tip.pos);
    ship.add(tip.light);

    tip.sprite = new THREE.Sprite(spriteMatBase.clone());
    tip.sprite.position.copy(tip.pos);
    tip.sprite.scale.setScalar(1.9 * tip.scale);
    ship.add(tip.sprite);
  }

  // 8 pre-built crackling St. Elmo electric field variants (core + soft outer cyan bloom)
  const coreLineMat = new THREE.LineBasicMaterial({
    color: 0xbef9ff,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const haloLineMat = new THREE.LineBasicMaterial({
    color: 0x03dffa,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });

  const fieldGeos: THREE.BufferGeometry[] = [];
  const fieldGroups: THREE.Group[] = [];
  for (let i = 0; i < 8; i++) {
    const fg = buildElectricVariant(i);
    fieldGeos.push(fg);
    const holder = new THREE.Group();
    const coreLines = new THREE.LineSegments(fg, coreLineMat);
    const haloLines = new THREE.LineSegments(fg, haloLineMat);
    haloLines.scale.setScalar(1.008);
    holder.add(coreLines, haloLines);
    holder.visible = i === 0;
    ship.add(holder);
    fieldGroups.push(holder);
  }

  // Subtle upward drifting cyan plasma ions / embers
  const particleCount = 75;
  const pPos = new Float32Array(particleCount * 3);
  const pSpeed = new Float32Array(particleCount);
  const pOrigin = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    const anchor = mastTips[i % 3].pos;
    const ox = anchor.x + hashSigned(i * 17 + 3) * 0.9;
    const oy = anchor.y + hash1(i * 23 + 7) * 1.4;
    const oz = anchor.z + hashSigned(i * 31 + 11) * 0.9;
    pOrigin[i * 3] = ox;
    pOrigin[i * 3 + 1] = oy;
    pOrigin[i * 3 + 2] = oz;
    pPos[i * 3] = ox;
    pPos[i * 3 + 1] = oy;
    pPos[i * 3 + 2] = oz;
    pSpeed[i] = 0.28 + hash1(i * 41) * 0.45;
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  const particleMat = new THREE.PointsMaterial({
    map: glowTex,
    color: 0x3ef0ff,
    size: 0.14,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  ship.add(new THREE.Points(particleGeo, particleMat));

  // Moonlight rim key + bright front fill so the ship stands out clearly even between lightning strikes
  const hemi = new THREE.HemisphereLight(0x6aa8dc, 0x162840, 1.75);
  scene.add(hemi);
  const rimLight = new THREE.DirectionalLight(0xa6d8ff, 3.4);
  rimLight.position.set(-7.5, 6.0, -6.2);
  scene.add(rimLight);
  const fillLight = new THREE.DirectionalLight(0x7ec2f0, 2.2);
  fillLight.position.set(6.5, 3.4, 7.2);
  scene.add(fillLight);
  const deckGlow = new THREE.PointLight(0x0ee2ff, 8, 18, 1.4);
  deckGlow.position.set(0.2, 1.8, 3.4);
  ship.add(deckGlow);

  let width = 1280;
  let height = 720;
  let mouseX = 0;
  let mouseY = 0;
  let targetMouseX = 0;
  let targetMouseY = 0;
  let visible = true;
  let tabVisible = !document.hidden;
  let rafId = 0;
  let frame = 0;
  let started = false;
  const startMs = performance.now();

  const resize = () => {
    const rect = container.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };

  const renderAt = (t: number) => {
    const isNarrow = width < 920;

    // Gentle ocean swell & ship motion
    ship.rotation.order = "YXZ";
    ship.rotation.y = -0.44 + Math.sin(t * 0.22) * 0.05 + mouseX * 0.14;
    ship.rotation.x = 0.018 * Math.cos(t * 1.1) + mouseY * 0.04;
    ship.rotation.z = 0.028 * Math.sin(t * 1.38);
    ship.position.y = 0.04 * Math.sin(t * 1.72);

    // Push ship right on desktop so left headline sits over calm obsidian dark water
    ship.position.x = isNarrow ? 0.15 : 1.75;
    ship.position.z = isNarrow ? -0.35 : -0.35;

    // Breathing camera with subtle pointer parallax — framed so hull, bowsprit, masts, and water all breathe
    const camX = (isNarrow ? 0.9 : 1.9) + Math.sin(t * 0.18) * 0.42 + mouseX * 0.55;
    const camY = (isNarrow ? 2.55 : 2.38) + Math.cos(t * 0.24) * 0.14 - mouseY * 0.26;
    const camZ = isNarrow ? 13.6 : 12.6 + Math.sin(t * 0.16) * 0.35;
    const aimX = isNarrow ? 0.05 : -0.35;
    camera.position.set(camX, camY, camZ);
    camera.lookAt(aimX, 1.9, 0);

    // Update fluid water shader uniforms (Gerstner waves, wake, camera reflection, plasma shimmer)
    waterUniforms.uTime.value = t;
    waterUniforms.uShipPos.value.set(ship.position.x, ship.position.z);
    waterUniforms.uCamPos.value.copy(camera.position);

    // St. Elmo's Fire lightning burst: ~1s strike once every 10s (calm glowing finials in between).
    const cycleT = t % 10.0;
    let boltAlpha = 0;
    if (cycleT >= 0.8 && cycleT <= 1.85) {
      const u = (cycleT - 0.8) / 1.05; // 0..1 across ~1.05s burst
      if (u < 0.08) boltAlpha = u / 0.08;
      else if (u < 0.28) boltAlpha = 1.0;
      else if (u < 0.42) boltAlpha = 0.28 + 0.14 * Math.sin(t * 48.0); // brief dark gap before re-strike
      else if (u < 0.66) boltAlpha = 0.96 + 0.14 * Math.sin(t * 53.0); // second bright peak
      else boltAlpha = Math.max(0, Math.pow(1 - (u - 0.66) / 0.34, 1.6));
    }
    const calmGlow = 0.52 + 0.08 * Math.sin(t * 2.1);
    const surge = calmGlow + boltAlpha * (1.05 + 0.14 * Math.sin(t * 31.0));
    waterUniforms.uStrike.value = boltAlpha;

    // Drive live ambilight bleed behind/around the hero frame from the 3D scene energy
    hero.style.setProperty("--ef-ambi-op", (0.42 + 0.48 * boltAlpha + 0.07 * Math.sin(t * 2.1)).toFixed(3));
    hero.style.setProperty("--ef-ambi-flash", boltAlpha.toFixed(3));
    hero.style.setProperty("--ef-ambi-x", `${(isNarrow ? 50 : 69) + Math.sin(t * 0.22) * 3.5}%`);

    const showBolts = boltAlpha > 0.04;
    const activeIdx = Math.floor(frame / 2) % fieldGroups.length;
    for (let i = 0; i < fieldGroups.length; i++) {
      fieldGroups[i].visible = showBolts && i === activeIdx;
    }
    coreLineMat.opacity = Math.min(1, 0.96 * boltAlpha);
    haloLineMat.opacity = Math.min(0.65, 0.48 * boltAlpha);

    for (let i = 0; i < mastTips.length; i++) {
      const tip = mastTips[i];
      tip.light.intensity = (i === 1 ? 22 : 16) * tip.scale * surge;
      tip.sprite.scale.setScalar((1.05 + 1.05 * surge) * tip.scale);
      (tip.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, 0.58 + 0.42 * boltAlpha);
    }

    // Drift plasma ions upward from the mast tips (subtle when calm, brighter during strikes)
    particleMat.opacity = 0.26 + 0.52 * boltAlpha;
    const pa = particleGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < particleCount; i++) {
      const cycle = (t * pSpeed[i] + i * 0.13) % 1;
      const ox = pOrigin[i * 3];
      const oy = pOrigin[i * 3 + 1];
      const oz = pOrigin[i * 3 + 2];
      pa.setXYZ(
        i,
        ox + Math.sin(t * 1.9 + i) * 0.12,
        oy + cycle * 1.55 - 0.35,
        oz + Math.cos(t * 1.6 + i) * 0.12,
      );
    }
    pa.needsUpdate = true;

    renderer.render(scene, camera);
    if (!started) {
      started = true;
      container.setAttribute("data-ready", "true");
      container.style.opacity = "1";
      const poster = container.parentElement?.querySelector<HTMLElement>("[data-ef-ship-poster]");
      if (poster) poster.style.opacity = "0";
    }
  };

  const loop = () => {
    rafId = 0;
    if (!visible || !tabVisible) return;
    mouseX += (targetMouseX - mouseX) * 0.055;
    mouseY += (targetMouseY - mouseY) * 0.055;
    const t = (performance.now() - startMs) * 0.001;
    frame += 1;
    renderAt(t);
    rafId = window.requestAnimationFrame(loop);
  };

  const kick = () => {
    if (!reduceMotion && visible && tabVisible && !rafId) {
      rafId = window.requestAnimationFrame(loop);
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    const rect = hero.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    targetMouseX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    targetMouseY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
  };
  const onPointerLeave = () => {
    targetMouseX = 0;
    targetMouseY = 0;
  };
  const onVisibility = () => {
    tabVisible = !document.hidden;
    kick();
  };

  const ro = new ResizeObserver(() => {
    resize();
    if (reduceMotion) renderAt(1.25);
  });
  ro.observe(container);

  const io = new IntersectionObserver(
    (entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      kick();
    },
    { threshold: 0.01 },
  );
  io.observe(hero);

  hero.addEventListener("pointermove", onPointerMove, { passive: true });
  hero.addEventListener("pointerleave", onPointerLeave, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);

  resize();
  renderAt(1.25); // Show iconic strike frame under prefers-reduced-motion; live loop starts at t=0
  if (!reduceMotion) kick();

  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    ro.disconnect();
    io.disconnect();
    hero.removeEventListener("pointermove", onPointerMove);
    hero.removeEventListener("pointerleave", onPointerLeave);
    document.removeEventListener("visibilitychange", onVisibility);
    fieldGeos.forEach((g) => g.dispose());
    oceanGeo.dispose();
    coreOrbGeo.dispose();
    particleGeo.dispose();
    glowTex.dispose();
    hullMat.dispose();
    riggingMat.dispose();
    sailMat.dispose();
    oceanMat.dispose();
    coreOrbMat.dispose();
    spriteMatBase.dispose();
    coreLineMat.dispose();
    haloLineMat.dispose();
    particleMat.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}

const mountedHosts = new WeakSet<HTMLElement>();

function scheduleMount() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const attempt = () => {
    const host = document.querySelector<HTMLElement>("[data-ef-ship-3d]");
    if (!host || mountedHosts.has(host)) return;
    mountedHosts.add(host);
    mountShip3D(host);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", attempt, { once: true });
  } else {
    window.requestAnimationFrame(attempt);
  }
}

const hero3dStyles = stylex.create({
  ambilight: {
    position: "absolute",
    inset: "-2.5rem -4.5rem -5rem -4.5rem",
    zIndex: -1,
    pointerEvents: "none",
    filter: "blur(68px)",
    opacity: "var(--ef-ambi-op, 0.45)",
    backgroundImage:
      "radial-gradient(46% 58% at var(--ef-ambi-x, 69%) 34%, rgba(3, 223, 250, 0.34), rgba(14, 116, 174, 0.16) 45%, transparent 74%), radial-gradient(38% 42% at 24% 68%, rgba(8, 145, 178, 0.2), transparent 72%)",
    transitionProperty: "opacity",
    transitionDuration: "90ms",
    transitionTimingFunction: "linear",
  },
  ambilightFlash: {
    position: "absolute",
    inset: "-2rem -3.5rem -4rem -3.5rem",
    zIndex: -1,
    pointerEvents: "none",
    filter: "blur(84px)",
    opacity: "var(--ef-ambi-flash, 0)",
    backgroundImage:
      "radial-gradient(42% 52% at var(--ef-ambi-x, 69%) 26%, rgba(165, 243, 255, 0.42), rgba(3, 223, 250, 0.22) 48%, transparent 76%)",
  },
  wrap: {
    position: "absolute",
    inset: 0,
    zIndex: 0,
    overflow: "hidden",
    pointerEvents: "none",
    backgroundColor: "#06090f",
  },
  poster: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    display: "block",
    objectFit: "cover",
    objectPosition: "78% 42%",
    opacity: 0.9,
    transitionProperty: "opacity",
    transitionDuration: "420ms",
    transitionTimingFunction: "ease",
  },
  canvas: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    display: "block",
    opacity: 0,
    transitionProperty: "opacity",
    transitionDuration: "480ms",
    transitionTimingFunction: "ease",
  },
  scrim: {
    position: "absolute",
    inset: 0,
    backgroundImage: {
      default:
        "linear-gradient(90deg, rgba(6, 7, 10, 0.82) 0%, rgba(6, 7, 10, 0.48) 36%, rgba(6, 7, 10, 0.04) 64%, rgba(6, 7, 10, 0.08) 100%), linear-gradient(180deg, rgba(6, 7, 10, 0.28) 0%, transparent 18%, transparent 78%, rgba(6, 7, 10, 0.88) 100%), radial-gradient(680px 420px at 74% 38%, rgba(3, 223, 250, 0.14), transparent 72%)",
      "@media (max-width: 56rem)":
        "linear-gradient(180deg, rgba(6, 7, 10, 0.68) 0%, rgba(6, 7, 10, 0.82) 52%, rgba(6, 7, 10, 0.94) 100%)",
    },
  },
});

export function HeroShip3D({ posterSrc }: { posterSrc: string }) {
  scheduleMount();

  return (
    <>
      <div {...sx(hero3dStyles.ambilight)} aria-hidden="true" />
      <div {...sx(hero3dStyles.ambilightFlash)} aria-hidden="true" />
      <div {...sx(hero3dStyles.wrap)} aria-hidden="true">
        <img
          {...sx(hero3dStyles.poster)}
          data-ef-ship-poster=""
          src={posterSrc}
          alt=""
          width="960"
          height="720"
          fetchpriority="high"
        />
        <div {...sx(hero3dStyles.canvas)} data-ef-ship-3d="" />
        <div {...sx(hero3dStyles.scrim)} />
      </div>
    </>
  );
}
