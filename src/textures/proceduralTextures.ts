import * as THREE from 'three';
import type { PlanetId } from '../types.ts';

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2d(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy);
  const b = hash2d(ix + 1, iy);
  const c = hash2d(ix, iy + 1);
  const d = hash2d(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let maxAmp = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise2d(x * freq, y * freq);
    maxAmp += amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return maxAmp > 0 ? value / maxAmp : 0;
}

// Equirectangular continent macro-mask approximating Americas, Africa/Eurasia, Australia, and Antarctica
function earthContinentMask(u: number, v: number, detailNoise: number): number {
  // u in [0,1]: 0.0 -> -180deg, 0.5 -> 0deg (Prime Meridian), 1.0 -> +180deg
  // v in [0,1]: 0.0 -> North Pole (+90), 0.5 -> Equator, 1.0 -> South Pole (-90)
  const gaussian = (cx: number, cy: number, rx: number, ry: number, weight = 1) => {
    // Wrap horizontal distance across equirectangular seam
    let dx = Math.abs(u - cx);
    if (dx > 0.5) dx = 1 - dx;
    const dy = v - cy;
    return weight * Math.exp(-(dx * dx) / (2 * rx * rx) - (dy * dy) / (2 * ry * ry));
  };

  let macro = 0;
  // North America
  macro = Math.max(macro, gaussian(0.22, 0.27, 0.085, 0.095, 1.0));
  // South America
  macro = Math.max(macro, gaussian(0.32, 0.61, 0.048, 0.11, 1.0));
  // Greenland
  macro = Math.max(macro, gaussian(0.38, 0.13, 0.04, 0.045, 0.9));
  // Africa
  macro = Math.max(macro, gaussian(0.55, 0.51, 0.068, 0.13, 1.0));
  // Europe
  macro = Math.max(macro, gaussian(0.55, 0.23, 0.065, 0.065, 0.95));
  // Eurasia / Asia
  macro = Math.max(macro, gaussian(0.74, 0.26, 0.135, 0.105, 1.05));
  // India
  macro = Math.max(macro, gaussian(0.71, 0.41, 0.032, 0.055, 0.92));
  // Australia
  macro = Math.max(macro, gaussian(0.86, 0.65, 0.052, 0.055, 0.96));
  // Antarctica
  if (v > 0.87) {
    macro = Math.max(macro, Math.min(1, (v - 0.87) * 9));
  }

  // Perturb coastlines with multi-octave fbm noise for natural fractal borders
  return macro * 0.72 + detailNoise * 0.42;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isSRGB: boolean,
  anisotropy = 4
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralPlanetTexture(id: PlanetId): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = (v - 0.5) * Math.PI;
    const absLat = Math.abs(v - 0.5) * 2;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      // Seamless horizontal wrapping via cylindrical coordinates
      const angle = u * Math.PI * 2;
      const nx = Math.cos(angle) * 2.4 + 4.1;
      const nz = Math.sin(angle) * 2.4 + 7.3;
      const ny = v * 4.8;
      const n = fbm(nx + ny * 0.25, nz + ny * 0.85, 4);
      const detail = fbm(nx * 3.1 + 10, nz * 3.1 + ny * 2.4, 3);

      let r = 128;
      let g = 128;
      let b = 128;

      switch (id) {
        case 'sun': {
          const plasma = fbm(nx * 2.5, ny * 2.5 + nz * 0.6, 4);
          r = 255;
          g = Math.min(255, Math.floor(145 + plasma * 105));
          b = Math.min(255, Math.floor(25 + plasma * 75));
          break;
        }
        case 'mercury': {
          const crater = Math.abs(detail - 0.5) * 2;
          const base = 95 + n * 75 - crater * 28;
          r = base + 6;
          g = base + 2;
          b = base - 4;
          break;
        }
        case 'venus': {
          const band = Math.sin(v * 18 + n * 5) * 0.5 + 0.5;
          r = 205 + band * 32;
          g = 158 + band * 35 + detail * 12;
          b = 88 + band * 25;
          break;
        }
        case 'earth': {
          const continent = earthContinentMask(u, v, n * 0.6 + detail * 0.4);
          const iceCap = absLat > 0.84 - n * 0.06;
          if (iceCap) {
            r = 232;
            g = 242;
            b = 250;
          } else if (continent > 0.52) {
            const elev = Math.min(1, (continent - 0.52) / 0.55);
            const arid = Math.max(0, 1 - Math.abs(absLat - 0.25) * 4.2);
            r = 44 + elev * 102 + arid * 88;
            g = 104 + elev * 58 + arid * 42;
            b = 42 + elev * 38;
          } else {
            const shelf = Math.max(0, (continent - 0.36) / 0.16);
            r = 8 + shelf * 24;
            g = 38 + shelf * 68;
            b = 104 + shelf * 88;
          }
          break;
        }
        case 'moon': {
          const maria = n > 0.54 ? 0.74 : 1.0;
          const vBase = (118 + detail * 82) * maria;
          r = vBase;
          g = vBase;
          b = vBase + 3;
          break;
        }
        case 'mars': {
          const rust = n * 0.7 + detail * 0.3;
          const cap = absLat > 0.88 - detail * 0.05;
          if (cap) {
            r = 235;
            g = 225;
            b = 218;
          } else {
            r = 156 + rust * 75;
            g = 72 + rust * 55;
            b = 42 + rust * 34;
          }
          break;
        }
        case 'jupiter': {
          const swirl = fbm(nx * 2.2, ny * 6.5 + nz * 0.4, 4);
          const belt = Math.sin(lat * 18 + swirl * 3.2);
          const storm = Math.hypot((u - 0.58) * 3.2, (v - 0.61) * 6.5);
          if (storm < 0.26) {
            const t = 1 - storm / 0.26;
            r = 214 + t * 24;
            g = 112 - t * 18;
            b = 74 - t * 12;
          } else if (belt > 0.15) {
            r = 218 + detail * 24;
            g = 196 + detail * 22;
            b = 165 + detail * 18;
          } else {
            r = 178 + swirl * 38;
            g = 132 + swirl * 28;
            b = 94 + swirl * 20;
          }
          break;
        }
        case 'saturn': {
          const band = Math.sin(lat * 22 + n * 2.0) * 0.5 + 0.5;
          r = 204 + band * 34;
          g = 182 + band * 30;
          b = 132 + band * 25;
          break;
        }
        case 'uranus': {
          const haze = Math.sin(lat * 10 + n * 1.4) * 0.5 + 0.5;
          r = 128 + haze * 30;
          g = 210 + haze * 25;
          b = 224 + haze * 22;
          break;
        }
        case 'neptune': {
          const band = Math.sin(lat * 14 + n * 2.4) * 0.5 + 0.5;
          r = 38 + band * 36;
          g = 86 + band * 56;
          b = 195 + band * 52;
          break;
        }
        case 'io': {
          const sulfur = n * 0.65 + detail * 0.35;
          const caldera = detail > 0.74 ? (detail - 0.74) * 3.8 : 0;
          r = 215 + sulfur * 38 - caldera * 145;
          g = 175 + sulfur * 50 - caldera * 135;
          b = 52 + sulfur * 32 - caldera * 35;
          if (caldera > 0.72) {
            r = 255;
            g = 95;
            b = 20;
          }
          break;
        }
        case 'europa': {
          const ridge = Math.abs(Math.sin((u * 14 + n * 3.2) * Math.PI) * Math.cos((v * 11 - detail * 2.8) * Math.PI));
          const lineae = ridge < 0.08 ? (0.08 - ridge) * 11 : 0;
          r = 218 + n * 22 - lineae * 62;
          g = 212 + n * 20 - lineae * 98;
          b = 198 + n * 20 - lineae * 118;
          break;
        }
        case 'ganymede': {
          const groove = Math.sin(v * 34 + n * 6) * 0.5 + 0.5;
          const darkRegion = n > 0.56 ? 0.65 : 1.0;
          const base = (128 + detail * 55 + groove * 24) * darkRegion;
          r = base + 8;
          g = base + 4;
          b = base - 2;
          break;
        }
        case 'callisto': {
          const craterSpark = detail > 0.76 ? 90 : 0;
          const base = 68 + n * 48;
          r = base + craterSpark + 6;
          g = base + craterSpark + 2;
          b = base + craterSpark - 4;
          break;
        }
        case 'enceladus': {
          const tiger = v > 0.72 && Math.sin(u * 26 + n * 3) > 0.78 ? 1 : 0;
          r = tiger ? 135 : 226 + detail * 26;
          g = tiger ? 205 : 236 + detail * 18;
          b = tiger ? 250 : 246 + detail * 9;
          break;
        }
        case 'titan': {
          const haze = Math.sin(lat * 8 + n * 1.8) * 0.5 + 0.5;
          r = 210 + haze * 30;
          g = 148 + haze * 32;
          b = 62 + haze * 20;
          break;
        }
        case 'pluto': {
          // Bright nitrogen heart (Sputnik Planitia) vs dark reddish tholins
          const heartDist = Math.hypot((u - 0.52) * 3.8, (v - 0.48) * 5.2);
          if (heartDist < 0.42 + detail * 0.14) {
            r = 228 + detail * 18;
            g = 216 + detail * 16;
            b = 198 + detail * 14;
          } else {
            const tholin = n * 0.7 + detail * 0.3;
            r = 135 + tholin * 68;
            g = 96 + tholin * 55;
            b = 78 + tholin * 42;
          }
          break;
        }
        case 'charon': {
          const polarCap = v < 0.18 + detail * 0.05;
          if (polarCap) {
            r = 138;
            g = 78;
            b = 64;
          } else {
            const vBase = 108 + n * 58;
            r = vBase + 4;
            g = vBase;
            b = vBase - 4;
          }
          break;
        }
        case 'halley': {
          const jet = detail > 0.78 ? 65 : 0;
          const dark = 42 + n * 38;
          r = dark + jet * 0.5;
          g = dark + jet * 0.75;
          b = dark + jet;
          break;
        }
        case 'jwst':
        case 'parker':
        case 'voyager1': {
          r = 210;
          g = 190;
          b = 140;
          break;
        }
      }

      data[idx] = Math.max(0, Math.min(255, r));
      data[idx + 1] = Math.max(0, Math.min(255, g));
      data[idx + 2] = Math.max(0, Math.min(255, b));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true);
}

export function createProceduralCloudTexture(tint = '#ffffff'): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const color = new THREE.Color(tint);
  const cr = Math.round(color.r * 255);
  const cg = Math.round(color.g * 255);
  const cb = Math.round(color.b * 255);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const angle = u * Math.PI * 2;
      const nx = Math.cos(angle) * 2.8 + 11.2;
      const nz = Math.sin(angle) * 2.8 + 3.7;
      const wisp = fbm(nx + Math.sin(v * 6) * 0.5, nz + v * 5.2, 4);
      const alpha = Math.max(0, Math.min(1, (wisp - 0.5) * 2.8));
      const idx = (y * w + x) * 4;
      img.data[idx] = cr;
      img.data[idx + 1] = cg;
      img.data[idx + 2] = cb;
      img.data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true);
}

export function createProceduralEarthNightTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const absLat = Math.abs(v - 0.5) * 2;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const angle = u * Math.PI * 2;
      const nx = Math.cos(angle) * 2.4 + 4.1;
      const nz = Math.sin(angle) * 2.4 + 7.3;
      const ny = v * 4.8;
      const n = fbm(nx + ny * 0.25, nz + ny * 0.85, 4);
      const detail = fbm(nx * 3.1 + 10, nz * 3.1 + ny * 2.4, 3);
      const continent = earthContinentMask(u, v, n * 0.6 + detail * 0.4);
      const cityNoise = fbm(nx * 7.5 + 21, nz * 7.5 + ny * 6.5, 3);
      const isLand = continent > 0.53 && absLat < 0.72;
      const glow = isLand && cityNoise > 0.58 ? (cityNoise - 0.58) * 3.2 : 0;
      const idx = (y * w + x) * 4;
      img.data[idx] = Math.min(255, Math.round(glow * 255));
      img.data[idx + 1] = Math.min(255, Math.round(glow * 195));
      img.data[idx + 2] = Math.min(255, Math.round(glow * 110));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true);
}

export function createProceduralEarthSpecularTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const angle = u * Math.PI * 2;
      const nx = Math.cos(angle) * 2.4 + 4.1;
      const nz = Math.sin(angle) * 2.4 + 7.3;
      const ny = v * 4.8;
      const n = fbm(nx + ny * 0.25, nz + ny * 0.85, 4);
      const detail = fbm(nx * 3.1 + 10, nz * 3.1 + ny * 2.4, 3);
      const continent = earthContinentMask(u, v, n * 0.6 + detail * 0.4);
      const spec = continent <= 0.52 ? 210 : 18;
      const idx = (y * w + x) * 4;
      img.data[idx] = spec;
      img.data[idx + 1] = spec;
      img.data[idx + 2] = spec;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, false);
}

export function createProceduralFlatNormalTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(4, 4);
  ctx.fillStyle = 'rgb(128, 128, 255)';
  ctx.fillRect(0, 0, 4, 4);
  return finalizeTexture(canvas, false, 1);
}

export function createProceduralSaturnRingTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 32;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let x = 0; x < w; x++) {
    const t = x / (w - 1);
    // Radial ring opacity with Cassini division around t=0.62
    const cassini = Math.exp(-Math.pow((t - 0.62) / 0.032, 2));
    const encke = Math.exp(-Math.pow((t - 0.85) / 0.012, 2));
    const innerFade = THREE.MathUtils.smoothstep(t, 0.02, 0.14);
    const outerFade = 1 - THREE.MathUtils.smoothstep(t, 0.9, 1.0);
    const microBands = 0.72 + 0.28 * Math.sin(t * 140) * Math.cos(t * 43);
    const alpha = Math.max(
      0,
      Math.min(1, innerFade * outerFade * microBands * (1 - cassini * 0.92) * (1 - encke * 0.75))
    );
    const tone = 185 + 55 * Math.sin(t * 25 + 0.7);
    for (let y = 0; y < h; y++) {
      const idx = (y * w + x) * 4;
      img.data[idx] = Math.min(255, tone + 22);
      img.data[idx + 1] = Math.min(255, tone + 6);
      img.data[idx + 2] = Math.min(255, tone - 24);
      img.data[idx + 3] = Math.round(alpha * 235);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralStarfieldTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.fillStyle = '#020307';
  ctx.fillRect(0, 0, w, h);

  // Subtle Milky Way galactic band tinting
  const img = ctx.getImageData(0, 0, w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const bandCenter = 0.5 + 0.18 * Math.sin(u * Math.PI * 2 + 0.9);
      const dist = Math.abs(v - bandCenter);
      const band = Math.exp(-Math.pow(dist / 0.16, 2));
      const nebula = fbm(u * 9.0, v * 5.0, 4);
      const dust = fbm(u * 18.0 + 5.2, v * 10.0 + 1.4, 3);
      const glow = band * Math.max(0, nebula - 0.25) * (0.65 + dust * 0.55);
      const idx = (y * w + x) * 4;
      img.data[idx] = Math.min(255, Math.round(3 + glow * 42));
      img.data[idx + 1] = Math.min(255, Math.round(4 + glow * 48));
      img.data[idx + 2] = Math.min(255, Math.round(10 + glow * 78));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Crisp stars across skybox
  for (let i = 0; i < 2400; i++) {
    const sx = hash2d(i, 1.3) * w;
    const sy = hash2d(i, 9.7) * h;
    const size = hash2d(i, 4.1) > 0.96 ? 1.7 : hash2d(i, 6.2) > 0.8 ? 1.1 : 0.7;
    const temp = hash2d(i, 2.8);
    const alpha = 0.35 + hash2d(i, 7.4) * 0.65;
    ctx.fillStyle =
      temp > 0.78
        ? `rgba(180, 215, 255, ${alpha})`
        : temp < 0.2
          ? `rgba(255, 224, 185, ${alpha})`
          : `rgba(245, 248, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, size, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(canvas, true, 1);
}
