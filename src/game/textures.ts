import * as THREE from 'three';
import { DECK_FINISHES, DIRT_COLORS, TILE_FINISHES } from './catalog';
import type { DeckFinishId, TileFinishId } from './types';

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Smooth 2D value noise (0..1) */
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

/** Tileable 4-octave fractal Brownian motion (fBM) noise (0..1) */
export function fbm2d(x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2d(x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

/** Convert grayscale heightfield Float32Array to tangent-space RGB normal map canvas */
function heightToNormalCanvas(height: Float32Array, size: number, strength = 2.6): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Sobel 3x3 gradient
      const tl = sample(x - 1, y - 1);
      const l = sample(x - 1, y);
      const bl = sample(x - 1, y + 1);
      const t = sample(x, y - 1);
      const b = sample(x, y + 1);
      const tr = sample(x + 1, y - 1);
      const r = sample(x + 1, y);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
}

function finalizePbrMap(
  canvas: HTMLCanvasElement,
  isSRGB: boolean,
  maxAniso: number,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/** Realistic mosaic ceramic tiles with full PBR maps: Albedo, Normal, Roughness, Ambient Occlusion */
export function createPoolTileTextures(
  finishId: TileFinishId,
  maxAniso: number,
  repeatX = 5,
  repeatY = 7,
): PbrTextureSet {
  const preset = TILE_FINISHES.find((t) => t.id === finishId) ?? TILE_FINISHES[0];
  const size = 512;
  const cells = 8;
  const step = size / cells;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aCtx = aoCanvas.getContext('2d')!;

  const height = new Float32Array(size * size);

  // Recessed matte grout base
  ctx.fillStyle = preset.grout;
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(228,228,228)'; // matte grout roughness ~0.89
  rCtx.fillRect(0, 0, size, size);
  aCtx.fillStyle = 'rgb(142,142,142)'; // darkened recessed grout AO
  aCtx.fillRect(0, 0, size, size);
  height.fill(0.18);

  const baseColor = new THREE.Color(preset.color);
  const hsl = { h: 0, s: 0, l: 0 };
  baseColor.getHSL(hsl);

  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const r = hash2d(x * 3.17, y * 5.73);
      const r2 = hash2d(x * 7.1, y * 2.3);
      const tileCol = new THREE.Color().setHSL(
        hsl.h + (r - 0.5) * 0.03,
        Math.min(1, Math.max(0, hsl.s + (r2 - 0.5) * 0.1)),
        Math.min(0.95, Math.max(0.12, hsl.l + (r - 0.5) * 0.12)),
      );
      const pad = 4;
      const px = Math.round(x * step + pad);
      const py = Math.round(y * step + pad);
      const w = Math.round(step - pad * 2);
      const h = Math.round(step - pad * 2);

      // Ceramic tile color with glossy glaze gradient
      ctx.fillStyle = `#${tileCol.getHexString()}`;
      ctx.fillRect(px, py, w, h);

      // Organic micro-glaze mottling inside tile
      for (let m = 0; m < 4; m++) {
        const mx = px + hash2d(x * 11 + m, y * 3) * w;
        const my = py + hash2d(x * 5, y * 13 + m) * h;
        const mr = 14 + hash2d(m, x + y) * 18;
        const mg = ctx.createRadialGradient(mx, my, 1, mx, my, mr);
        mg.addColorStop(0, m % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,18,40,0.12)');
        mg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = mg;
        ctx.fillRect(px, py, w, h);
      }

      const grad = ctx.createLinearGradient(px, py, px + w, py + h);
      grad.addColorStop(0, 'rgba(255,255,255,0.22)');
      grad.addColorStop(0.45, 'rgba(255,255,255,0.03)');
      grad.addColorStop(1, 'rgba(0,10,24,0.18)');
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, w, h);

      if (finishId === 'marble_white') {
        ctx.strokeStyle = 'rgba(110, 128, 146, 0.34)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(px, py + h * r);
        ctx.bezierCurveTo(px + w * 0.3, py + h * (0.2 + r2 * 0.2), px + w * 0.7, py + h * (0.8 - r * 0.2), px + w, py + h * (1 - r));
        ctx.stroke();
      }

      // Glossy ceramic roughness (~0.14 - 0.24)
      const roughVal = Math.round(36 + r * 26);
      rCtx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
      rCtx.fillRect(px, py, w, h);

      // Clean bright center AO with slight bevel shadow at edges
      aCtx.fillStyle = 'rgb(252,252,252)';
      aCtx.fillRect(px + 2, py + 2, w - 4, h - 4);
      aCtx.strokeStyle = 'rgb(195,195,195)';
      aCtx.lineWidth = 2;
      aCtx.strokeRect(px + 1, py + 1, w - 2, h - 2);

      // Heightfield bevel per tile for normal mapping
      for (let ty = py; ty < py + h; ty++) {
        for (let tx = px; tx < px + w; tx++) {
          const edgeX = Math.min(tx - px, px + w - 1 - tx);
          const edgeY = Math.min(ty - py, py + h - 1 - ty);
          const bevel = Math.min(1, Math.min(edgeX, edgeY) / 4.5);
          const micro = (fbm2d(tx * 0.08 + x * 3, ty * 0.08 + y * 5, 2) - 0.5) * 0.06;
          height[ty * size + tx] = 0.22 + bevel * 0.72 + micro;
        }
      }
    }
  }

  const normalCanvas = heightToNormalCanvas(height, size, 3.0);

  return {
    map: finalizePbrMap(colorCanvas, true, maxAniso, repeatX, repeatY),
    normalMap: finalizePbrMap(normalCanvas, false, maxAniso, repeatX, repeatY),
    roughnessMap: finalizePbrMap(roughCanvas, false, maxAniso, repeatX, repeatY),
    aoMap: finalizePbrMap(aoCanvas, false, maxAniso, repeatX, repeatY),
  };
}

/** Realistic travertine stone / teak deck / slate slab PBR bundle */
export function createDeckTextures(
  finishId: DeckFinishId,
  maxAniso: number,
  repeatX = 6,
  repeatY = 6,
): PbrTextureSet {
  const preset = DECK_FINISHES.find((d) => d.id === finishId) ?? DECK_FINISHES[0];
  const size = 512;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aCtx = aoCanvas.getContext('2d')!;

  const height = new Float32Array(size * size);
  height.fill(0.15);

  const base = new THREE.Color(preset.color);
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);

  if (finishId === 'teak') {
    const planks = 8;
    const ph = size / planks;
    ctx.fillStyle = '#2d1c0f';
    ctx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(235,235,235)';
    rCtx.fillRect(0, 0, size, size);
    aCtx.fillStyle = 'rgb(120,120,120)';
    aCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < planks; i++) {
      const r = hash2d(i, 2.3);
      const col = new THREE.Color().setHSL(hsl.h + (r - 0.5) * 0.025, hsl.s, hsl.l + (r - 0.5) * 0.09);
      const py = Math.round(i * ph + 3);
      const h = Math.round(ph - 6);
      ctx.fillStyle = `#${col.getHexString()}`;
      ctx.fillRect(0, py, size, h);
      rCtx.fillStyle = `rgb(${Math.round(145 + r * 35)},${Math.round(145 + r * 35)},${Math.round(145 + r * 35)})`;
      rCtx.fillRect(0, py, size, h);
      aCtx.fillStyle = 'rgb(248,248,248)';
      aCtx.fillRect(0, py + 2, size, h - 4);

      for (let g = 0; g < 12; g++) {
        const gy = py + (g / 12) * h;
        ctx.strokeStyle = g % 2 === 0 ? 'rgba(32,18,8,0.2)' : 'rgba(255,220,175,0.08)';
        ctx.lineWidth = 1.2 + hash2d(i, g) * 1.4;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        for (let sx = 0; sx <= size; sx += 32) {
          const wave = (fbm2d(sx * 0.01 + i * 3, gy * 0.04, 3) - 0.5) * 7;
          ctx.lineTo(sx, gy + wave);
        }
        ctx.stroke();
      }

      for (let y = py; y < py + h; y++) {
        const edgeY = Math.min(y - py, py + h - 1 - y);
        const bevel = Math.min(1, edgeY / 3);
        for (let x = 0; x < size; x++) {
          const grain = fbm2d(x * 0.015, y * 0.18 + i * 7, 3);
          height[y * size + x] = 0.28 + bevel * 0.55 + (grain - 0.5) * 0.18;
        }
      }
    }
  } else {
    // Travertine / Slate ashlar stone slabs with fBM pores
    const cols = 4;
    const rows = 4;
    const cw = size / cols;
    const ch = size / rows;
    ctx.fillStyle = finishId === 'slate' ? '#2c333b' : '#857761';
    ctx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(240,240,240)';
    rCtx.fillRect(0, 0, size, size);
    aCtx.fillStyle = 'rgb(138,138,138)';
    aCtx.fillRect(0, 0, size, size);

    for (let y = 0; y < rows; y++) {
      const offset = y % 2 === 0 ? 0 : cw * 0.5;
      for (let x = -1; x <= cols; x++) {
        const r = hash2d(x + y * 5, y * 1.9);
        const col = new THREE.Color().setHSL(hsl.h, hsl.s * (0.8 + r * 0.35), hsl.l + (r - 0.5) * 0.09);
        const px = Math.round(x * cw + offset + 3);
        const py = Math.round(y * ch + 3);
        const w = Math.round(cw - 6);
        const h = Math.round(ch - 6);

        ctx.fillStyle = `#${col.getHexString()}`;
        ctx.fillRect(px, py, w, h);

        const rv = finishId === 'slate' ? 140 + r * 45 : 178 + r * 42;
        rCtx.fillStyle = `rgb(${Math.round(rv)},${Math.round(rv)},${Math.round(rv)})`;
        rCtx.fillRect(px, py, w, h);
        aCtx.fillStyle = 'rgb(246,246,246)';
        aCtx.fillRect(px + 2, py + 2, w - 4, h - 4);

        // Multi-scale stone fBM veining & pores
        const x0 = Math.max(0, px);
        const x1 = Math.min(size, px + w);
        const y0 = Math.max(0, py);
        const y1 = Math.min(size, py + h);

        for (let s = 0; s < 55; s++) {
          const sx = px + hash2d(s + x * 13, y * 17) * (w - 4);
          const sy = py + hash2d(s * 3.1, x + y * 11) * (h - 4);
          const sr = 2 + hash2d(s, x * 2) * 10;
          ctx.fillStyle = s % 3 === 0 ? 'rgba(255,248,236,0.1)' : 'rgba(25,20,14,0.11)';
          ctx.fillRect(sx, sy, sr, sr * 0.45);
        }

        for (let ty = y0; ty < y1; ty++) {
          const edgeY = Math.min(ty - py, py + h - 1 - ty);
          for (let tx = x0; tx < x1; tx++) {
            const edgeX = Math.min(tx - px, px + w - 1 - tx);
            const bevel = Math.min(1, Math.min(edgeX, edgeY) / 3.5);
            const n = fbm2d(tx * 0.04 + x * 7, ty * 0.04 + y * 11, 3);
            const pit = n < 0.34 ? -0.14 : 0;
            height[ty * size + tx] = 0.25 + bevel * 0.56 + (n - 0.5) * 0.22 + pit;
          }
        }
      }
    }
  }

  const normalCanvas = heightToNormalCanvas(height, size, 2.8);

  return {
    map: finalizePbrMap(colorCanvas, true, maxAniso, repeatX, repeatY),
    normalMap: finalizePbrMap(normalCanvas, false, maxAniso, repeatX, repeatY),
    roughnessMap: finalizePbrMap(roughCanvas, false, maxAniso, repeatX, repeatY),
    aoMap: finalizePbrMap(aoCanvas, false, maxAniso, repeatX, repeatY),
  };
}

/** Rich procedural lawn with fBM moss variation, normal map & roughness */
export function createGrassTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nMacro = fbm2d(x * 0.028, y * 0.028, 3);
      const nMicro = fbm2d(x * 0.25, y * 0.25, 2);
      const idx = (y * size + x) * 4;
      const g = 52 + nMacro * 32 + (nMicro - 0.5) * 20;
      const r = 30 + nMacro * 20 + (nMicro - 0.5) * 14;
      const b = 18 + nMacro * 12 + (nMicro - 0.5) * 10;
      img.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      img.data[idx + 3] = 255;

      const rv = Math.round(215 + nMicro * 36);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      height[y * size + x] = nMacro * 0.35 + nMicro * 0.65;
    }
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Crisp grass blade flecks
  for (let i = 0; i < 1800; i++) {
    const bx = hash2d(i, 1.3) * size;
    const by = hash2d(i * 2.1, 4.7) * size;
    const s = hash2d(i, 9.1);
    ctx.fillStyle = s > 0.65 ? 'rgba(84,118,48,0.55)' : s > 0.3 ? 'rgba(42,68,24,0.55)' : 'rgba(24,42,14,0.5)';
    ctx.fillRect(bx, by, 1.5, 3 + s * 3.5);
  }

  const normalCanvas = heightToNormalCanvas(height, size, 2.2);
  return {
    map: finalizePbrMap(colorCanvas, true, maxAniso, 16, 16),
    normalMap: finalizePbrMap(normalCanvas, false, maxAniso, 16, 16),
    roughnessMap: finalizePbrMap(roughCanvas, false, maxAniso, 16, 16),
  };
}

/** Stucco wall plaster with procedural noise & normal relief */
export function createStuccoTextures(colorHex: string, maxAniso: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const base = new THREE.Color(colorHex);
  const br = base.r * 255;
  const bg = base.g * 255;
  const bb = base.b * 255;

  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm2d(x * 0.08, y * 0.08, 4);
      const grain = (hash2d(x * 1.9, y * 2.3) - 0.5) * 0.14;
      const shade = 0.72 + n * 0.24 + grain;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.max(0, Math.min(255, Math.round(br * shade)));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(bg * shade)));
      img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(bb * shade)));
      img.data[idx + 3] = 255;
      height[y * size + x] = n * 0.7 + (grain + 0.5) * 0.3;
    }
  }
  ctx.putImageData(img, 0, 0);
  const normalCanvas = heightToNormalCanvas(height, size, 2.2);
  return {
    map: finalizePbrMap(colorCanvas, true, maxAniso, 3, 2),
    normalMap: finalizePbrMap(normalCanvas, false, maxAniso, 3, 2),
  };
}

/** Mediterranean clay terracotta barrel roof tiles with normal map */
export function createTerracottaRoofTextures(maxAniso: number, repeatX = 5, repeatY = 3): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);

  const cols = 8;
  const rows = 5;
  for (let y = 0; y < size; y++) {
    const rowF = (y / size) * rows;
    const row = Math.floor(rowF);
    const ry = rowF - row;
    for (let x = 0; x < size; x++) {
      const colF = (x / size) * cols + (row % 2 === 0 ? 0 : 0.5);
      const col = Math.floor(colF);
      const rx = colF - col;
      const arch = Math.sin(rx * Math.PI);
      const lip = ry < 0.14 ? ry / 0.14 : 1.0;
      const rVar = hash2d(col * 3.1, row * 7.3);
      const n = fbm2d(x * 0.08, y * 0.08, 3);
      const h = arch * 0.75 * lip + n * 0.15;
      height[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const shade = 0.58 + arch * 0.42 + (rVar - 0.5) * 0.22 + (n - 0.5) * 0.16;
      const lapAO = ry < 0.16 ? 0.58 + (ry / 0.16) * 0.42 : 1.0;
      img.data[idx] = Math.min(255, Math.max(0, Math.round(142 * shade * lapAO)));
      img.data[idx + 1] = Math.min(255, Math.max(0, Math.round(68 * shade * lapAO)));
      img.data[idx + 2] = Math.min(255, Math.max(0, Math.round(42 * shade * lapAO)));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const normalCanvas = heightToNormalCanvas(height, size, 3.2);
  return {
    map: finalizePbrMap(colorCanvas, true, maxAniso, repeatX, repeatY),
    normalMap: finalizePbrMap(normalCanvas, false, maxAniso, repeatX, repeatY),
  };
}

/** Stained cedar / teak wood grain texture with normal map for pergolas, shutters, fences & furniture */
export function createWoodTextures(baseHex: string, maxAniso: number, repeatX = 2, repeatY = 2): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const base = new THREE.Color(baseHex);
  const br = base.r * 255;
  const bg = base.g * 255;
  const bb = base.b * 255;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = fbm2d(x * 0.015, y * 0.06, 3) * 14;
      const ring = Math.sin((y + warp) * 0.42) * 0.5 + 0.5;
      const fine = fbm2d(x * 0.05, y * 0.4, 2);
      const shade = 0.72 + ring * 0.3 + (fine - 0.5) * 0.2;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.max(0, Math.min(255, Math.round(br * shade)));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(bg * shade)));
      img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(bb * shade)));
      img.data[idx + 3] = 255;
      height[y * size + x] = ring * 0.55 + fine * 0.45;
    }
  }
  ctx.putImageData(img, 0, 0);
  const normalCanvas = heightToNormalCanvas(height, size, 2.0);
  return {
    map: finalizePbrMap(colorCanvas, true, maxAniso, repeatX, repeatY),
    normalMap: finalizePbrMap(normalCanvas, false, maxAniso, repeatX, repeatY),
  };
}

/** Stacked natural Mediterranean stone masonry wall with normal map */
export function createMasonryWallTextures(maxAniso: number, repeatX = 4, repeatY = 2): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  height.fill(0.15);

  ctx.fillStyle = '#3b3630';
  ctx.fillRect(0, 0, size, size);

  const rows = 6;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : 28;
    let cx = -offset;
    let bi = 0;
    while (cx < size) {
      const bw = 42 + Math.floor(hash2d(bi, r * 3.1) * 32);
      const v = hash2d(bi * 2.1, r * 5.7);
      const rr = Math.round(112 + v * 46);
      const gg = Math.round(102 + v * 38);
      const bb = Math.round(84 + v * 30);
      const px = Math.round(cx + 2);
      const py = Math.round(r * rh + 2);
      const pw = Math.round(bw - 4);
      const ph = Math.round(rh - 4);
      ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
      ctx.fillRect(px, py, pw, ph);

      for (let ty = Math.max(0, py); ty < Math.min(size, py + ph); ty++) {
        for (let tx = Math.max(0, px); tx < Math.min(size, px + pw); tx++) {
          const ex = Math.min(tx - px, px + pw - 1 - tx);
          const ey = Math.min(ty - py, py + ph - 1 - ty);
          const bev = Math.min(1, Math.min(ex, ey) / 3);
          const n = fbm2d(tx * 0.09, ty * 0.09, 2);
          height[ty * size + tx] = 0.25 + bev * 0.6 + (n - 0.5) * 0.2;
        }
      }
      cx += bw;
      bi++;
    }
  }
  const normalCanvas = heightToNormalCanvas(height, size, 3.0);
  return {
    map: finalizePbrMap(colorCanvas, true, maxAniso, repeatX, repeatY),
    normalMap: finalizePbrMap(normalCanvas, false, maxAniso, repeatX, repeatY),
  };
}

/** Warm interior glowing window texture with soft curtains & sky reflection tint */
export function createWindowInteriorTexture(warm = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  if (warm) {
    grad.addColorStop(0, '#2a3e54');
    grad.addColorStop(0.35, '#4b453c');
    grad.addColorStop(0.7, '#9c6e3b');
    grad.addColorStop(1, '#523820');
  } else {
    grad.addColorStop(0, '#1e354d');
    grad.addColorStop(0.55, '#2b4764');
    grad.addColorStop(1, '#182b3e');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle diagonal glass specular reflection streak
  ctx.fillStyle = 'rgba(200,230,255,0.14)';
  ctx.beginPath();
  ctx.moveTo(40, 0);
  ctx.lineTo(120, 0);
  ctx.lineTo(20, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();

  // Warm interior lamp glow pool if lit
  if (warm) {
    const glow = ctx.createRadialGradient(128, 175, 10, 128, 175, 95);
    glow.addColorStop(0, 'rgba(255,214,140,0.68)');
    glow.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 256, 256);
  }

  // Draped side curtains
  ctx.fillStyle = 'rgba(38,32,26,0.55)';
  ctx.fillRect(0, 0, 34, 256);
  ctx.fillRect(222, 0, 34, 256);
  ctx.strokeStyle = 'rgba(24,20,18,0.8)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.moveTo(0, 130);
  ctx.lineTo(256, 130);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Digital LED scoreboard texture for the Olympic Swimming Complex */
export function createScoreboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#09111a';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#1e3a5f';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 184);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('OLİMPİK YÜZME KOMPLEKSİ', 256, 52);

  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 54px monospace';
  ctx.fillText('00:48.24', 256, 118);

  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('KULVAR 1-8  ·  SU 25.0°C  ·  RESTORE IT', 256, 162);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Tileable shimmering underwater caustic web texture */
export function createCausticsTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      // Seamless dual-wave caustic interference lattice
      const w1 = Math.sin(u * 3 + Math.sin(v * 2) * 1.2);
      const w2 = Math.sin(v * 3 + Math.cos(u * 2) * 1.2);
      const w3 = Math.sin((u + v) * 2 + Math.sin((u - v) * 3) * 0.8);
      const net = 1 - Math.min(1, Math.abs(w1 + w2 * 0.65) * 0.62);
      const net2 = 1 - Math.min(1, Math.abs(w3) * 0.9);
      const intensity = Math.pow(Math.max(0, net * 0.72 + net2 * 0.28), 3.6);

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(145 + intensity * 110);
      img.data[idx + 1] = Math.round(230 + intensity * 25);
      img.data[idx + 2] = 255;
      img.data[idx + 3] = Math.round(intensity * 215);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 4);
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(6, 12, 20, 0.62)');
  grad.addColorStop(0.5, 'rgba(6, 12, 20, 0.28)');
  grad.addColorStop(1, 'rgba(6, 12, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/** Paint crisp, realistic multi-layered pool grime (algae filaments, mud silt, lime crust, rust) with visible tile breakup */
export function renderDirtOverlayCanvas(
  ctx: CanvasRenderingContext2D,
  dirt: number[],
  types: number[],
  foam: number[] | null,
  gridW: number,
  gridH: number,
  canvasW: number,
  canvasH: number,
  isWall = false,
): void {
  ctx.clearRect(0, 0, canvasW, canvasH);
  const img = ctx.createImageData(canvasW, canvasH);
  const data = img.data;
  const typeKeys = ['algae', 'mud', 'lime', 'rust', 'oil', 'stain'] as const;

  // Authentic sun-weathered grime tones (never neon confetti, never uniform black sludge)
  const palette: Record<(typeof typeKeys)[number], [number, number, number]> = {
    algae: [62, 108, 42],
    mud: [112, 86, 56],
    lime: [204, 198, 178],
    rust: [148, 74, 34],
    oil: [48, 56, 66],
    stain: [98, 92, 64],
  };

  for (let py = 0; py < canvasH; py++) {
    const vNorm = py / canvasH;
    const gyF = vNorm * (gridH - 1);
    const gy0 = Math.floor(gyF);
    const gy1 = Math.min(gridH - 1, gy0 + 1);
    const fy = gyF - gy0;
    const fySmooth = fy * fy * (3 - 2 * fy);

    for (let px = 0; px < canvasW; px++) {
      const uNorm = px / canvasW;
      const gxF = uNorm * (gridW - 1);
      const gx0 = Math.floor(gxF);
      const gx1 = Math.min(gridW - 1, gx0 + 1);
      const fx = gxF - gx0;
      const fxSmooth = fx * fx * (3 - 2 * fx);

      const i00 = gy0 * gridW + gx0;
      const i10 = gy0 * gridW + gx1;
      const i01 = gy1 * gridW + gx0;
      const i11 = gy1 * gridW + gx1;

      const w00 = (1 - fxSmooth) * (1 - fySmooth);
      const w10 = fxSmooth * (1 - fySmooth);
      const w01 = (1 - fxSmooth) * fySmooth;
      const w11 = fxSmooth * fySmooth;

      let dVal =
        (dirt[i00] ?? 0) * w00 +
        (dirt[i10] ?? 0) * w10 +
        (dirt[i01] ?? 0) * w01 +
        (dirt[i11] ?? 0) * w11;

      const fVal = foam
        ? (foam[i00] ?? 0) * w00 +
          (foam[i10] ?? 0) * w10 +
          (foam[i01] ?? 0) * w01 +
          (foam[i11] ?? 0) * w11
        : 0;

      if (dVal <= 0.02 && fVal <= 0.02) continue;

      // Multi-scale domain-warped organic fBM + ridged clump mask for tactile crusty edges
      const sx = isWall ? uNorm * 40 : uNorm * 11;
      const sy = isWall ? vNorm * 7 : vNorm * 14;
      const warpX = fbm2d(sx * 0.9 + 1.7, sy * 0.9 + 5.3, 2) - 0.5;
      const warpY = fbm2d(sx * 0.9 + 6.4, sy * 0.9 + 2.8, 2) - 0.5;
      const macro = fbm2d(sx + warpX * 1.9, sy + warpY * 1.9, 3);
      const mid = fbm2d(sx * 2.6 + warpX * 1.1, sy * 2.6 + warpY * 1.1, 3);
      const ridge = 1.0 - Math.abs(mid * 2.0 - 1.0); // crisp filament vein structure!
      const grit = valueNoise2d(px * 0.22, py * 0.22);

      // Smooth bilinear blend between neighboring dirt types
      const c00 = palette[typeKeys[types[i00] ?? 0] ?? 'algae'];
      const c10 = palette[typeKeys[types[i10] ?? 0] ?? 'algae'];
      const c01 = palette[typeKeys[types[i01] ?? 0] ?? 'algae'];
      const c11 = palette[typeKeys[types[i11] ?? 0] ?? 'algae'];

      let r = c00[0] * w00 + c10[0] * w10 + c01[0] * w01 + c11[0] * w11;
      let g = c00[1] * w00 + c10[1] * w10 + c01[1] * w01 + c11[1] * w11;
      let b = c00[2] * w00 + c10[2] * w10 + c01[2] * w01 + c11[2] * w11;

      if (isWall) {
        // Distinct vertical runoff streaks + chalky calcium waterline band
        const streak = fbm2d(uNorm * 82 + warpX * 0.5, vNorm * 5, 3);
        const streakMod = 0.65 + streak * 0.52 + (ridge - 0.5) * 0.22;
        r *= streakMod;
        g *= streakMod;
        b *= streakMod;

        const wlBand = Math.exp(-Math.pow((vNorm - 0.22) / 0.11, 2));
        const limeCrust = wlBand * Math.min(1, (0.35 + mid * 0.85) * 0.85);
        r = r * (1 - limeCrust) + 212 * limeCrust;
        g = g * (1 - limeCrust) + 206 * limeCrust;
        b = b * (1 - limeCrust) + 188 * limeCrust;
      } else {
        // Flaky algae filament highlights + crusty sediment mounds
        const matHighlight = ridge > 0.72 ? (ridge - 0.72) * 1.45 : 0;
        const shade = 0.72 + macro * 0.44 + (mid - 0.5) * 0.28 + (grit - 0.5) * 0.14;
        r = r * shade + matHighlight * 44;
        g = g * shade + matHighlight * 58;
        b = b * shade + matHighlight * 22;

        // Subtle crusty lime rim around the edges of heavy patches
        if (dVal > 0.34 && dVal < 0.62 && mid > 0.6) {
          const rim = (mid - 0.6) * 0.9;
          r = r * (1 - rim) + 196 * rim;
          g = g * (1 - rim) + 190 * rim;
          b = b * (1 - rim) + 168 * rim;
        }

        // Subtle darkened wet sediment in lowest valleys
        if (macro < 0.34) {
          const valley = (0.34 - macro) * 0.9;
          r *= 1 - valley * 0.36;
          g *= 1 - valley * 0.3;
          b *= 1 - valley * 0.26;
        }
      }

      // Soft seam darkening right at wall-floor edges
      const edgeU = Math.min(uNorm, 1 - uNorm);
      const edgeV = isWall ? 1 - vNorm : Math.min(vNorm, 1 - vNorm);
      const seamAO = 1 - Math.max(0, 0.13 - Math.min(edgeU, edgeV)) * 2.1;
      r *= seamAO;
      g *= seamAO;
      b *= seamAO;

      // Crisp organic patch breakup so real mosaic tiles visibly shine between grime patches!
      const clump = macro * 0.58 + ridge * 0.42;
      const patchMask = (clump - 0.32) * 1.75;
      const eff = Math.max(0, Math.min(1, dVal * 0.92 + (patchMask - 0.5) * 0.52));
      // Smooth threshold curve keeps thick clumps opaque while letting clean mosaic cracks breathe
      const alphaCurve = eff <= 0.12 ? 0 : Math.min(1, (eff - 0.12) / 0.55);
      let alpha = alphaCurve * (0.38 + eff * 0.48);
      if (isWall) {
        // Always retain faint waterline scum trace
        const wlKeep = Math.exp(-Math.pow((vNorm - 0.22) / 0.1, 2)) * 0.45 * dVal;
        alpha = Math.max(alpha, wlKeep);
      }

      // Crisp frothy white soap foam bubbles layer on top
      if (fVal > 0.02) {
        const bubble = 0.78 + grit * 0.26 + ridge * 0.2;
        const fa = Math.min(0.92, fVal * 0.9 * bubble);
        r = r * (1 - fa) + 244 * fa;
        g = g * (1 - fa) + 250 * fa;
        b = b * (1 - fa) + 255 * fa;
        alpha = Math.min(0.97, alpha + fa * (1 - alpha));
      }

      const outIdx = (py * canvasW + px) * 4;
      data[outIdx] = Math.max(0, Math.min(255, Math.round(r)));
      data[outIdx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[outIdx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[outIdx + 3] = Math.max(0, Math.min(255, Math.round(alpha * 255)));
    }
  }

  ctx.putImageData(img, 0, 0);
}

/** Fast smooth organic feathered brush update for real-time interactive scrubbing & foam spraying */
export function renderDirtOverlayCell(
  ctx: CanvasRenderingContext2D,
  dirt: number[],
  _types: number[],
  foam: number[] | null,
  gridW: number,
  gridH: number,
  canvasW: number,
  canvasH: number,
  idx: number,
): void {
  const gx = idx % gridW;
  const gy = Math.floor(idx / gridW);
  const cellW = canvasW / gridW;
  const cellH = canvasH / gridH;
  const cx = (gx + 0.5) * cellW;
  const cy = (gy + 0.5) * cellH;
  const d = dirt[idx] ?? 0;
  const f = foam ? foam[idx] ?? 0 : 0;

  // Soft overlapping radial erase so scrubbing yields smooth natural clean lanes
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const clearRad = Math.max(cellW, cellH) * 1.24;
  const eraseGrad = ctx.createRadialGradient(cx, cy, clearRad * 0.08, cx, cy, clearRad);
  const eraseStrength = d <= 0.02 ? 1.0 : Math.min(0.82, Math.max(0.14, (1 - d) * 0.92));
  eraseGrad.addColorStop(0, `rgba(0,0,0,${eraseStrength})`);
  eraseGrad.addColorStop(0.52, `rgba(0,0,0,${eraseStrength * 0.62})`);
  eraseGrad.addColorStop(0.82, `rgba(0,0,0,${eraseStrength * 0.2})`);
  eraseGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = eraseGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, clearRad, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Layer frothy white soap foam bubbles when foam cannon is active
  if (f > 0.02) {
    const fRad = Math.max(cellW, cellH) * 1.12;
    const fAlpha = Math.min(0.86, f * 0.88);
    const fg = ctx.createRadialGradient(cx, cy, 1, cx, cy, fRad);
    fg.addColorStop(0, `rgba(250,253,255,${fAlpha})`);
    fg.addColorStop(0.48, `rgba(222,243,255,${fAlpha * 0.72})`);
    fg.addColorStop(0.82, `rgba(205,235,255,${fAlpha * 0.22})`);
    fg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(cx, cy, fRad, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function createNameSprite(name: string, accentColor: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(11, 22, 34, 0.86)';
  ctx.beginPath();
  ctx.roundRect(12, 10, 232, 44, 10);
  ctx.fill();
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 14), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.9, 0.48, 1);
  return sprite;
}
