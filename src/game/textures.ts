import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Subtle cream/white mosaic tile facade (inspired by 明道樓 45×95mm tile & 抿石子).
 */
export function createFacadeTexture(
  baseHex: string,
  bandHex: string,
  floors: number,
  options?: { blueGlass?: boolean; curvedLight?: boolean; tilePattern?: boolean },
): THREE.CanvasTexture {
  const w = 512;
  const h = Math.max(256, Math.min(1024, floors * 96));
  const [canvas, ctx] = makeCanvas(w, h);

  // Base wall color
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle tile / terrazzo grain
  if (options?.tilePattern !== false) {
    ctx.strokeStyle = 'rgba(0,0,0,0.035)';
    ctx.lineWidth = 1;
    for (let y = 0; y < h; y += 12) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let x = 0; x < w; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }

  const floorH = h / floors;
  for (let f = 0; f < floors; f++) {
    const yTop = f * floorH;
    // Floor slab band / shadow
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(0, yTop + floorH - 10, w, 6);
    ctx.fillStyle = 'rgba(20,30,45,0.12)';
    ctx.fillRect(0, yTop + floorH - 4, w, 4);

    // Horizontal window band
    const winY = yTop + floorH * 0.18;
    const winH = floorH * 0.56;
    const cols = options?.blueGlass ? 8 : 6;
    const padX = 12;
    const gap = 10;
    const cellW = (w - padX * 2 - gap * (cols - 1)) / cols;

    for (let c = 0; c < cols; c++) {
      const wx = padX + c * (cellW + gap);
      // Recessed frame
      ctx.fillStyle = 'rgba(25,35,50,0.22)';
      ctx.fillRect(wx - 2, winY - 2, cellW + 4, winH + 4);

      const grad = ctx.createLinearGradient(wx, winY, wx + cellW, winY + winH);
      if (options?.blueGlass) {
        grad.addColorStop(0, '#6db3e8');
        grad.addColorStop(0.5, '#2d6fa3');
        grad.addColorStop(1, '#1e4b73');
      } else {
        grad.addColorStop(0, options?.curvedLight ? '#5c84a3' : '#53738c');
        grad.addColorStop(0.5, bandHex);
        grad.addColorStop(1, '#26384a');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(wx, winY, cellW, winH);

      // Soft anime sky reflection streak
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.moveTo(wx + cellW * 0.12, winY);
      ctx.lineTo(wx + cellW * 0.34, winY);
      ctx.lineTo(wx + cellW * 0.08, winY + winH);
      ctx.lineTo(wx, winY + winH);
      ctx.closePath();
      ctx.fill();

      // Center mullion
      ctx.fillStyle = 'rgba(235,240,245,0.45)';
      ctx.fillRect(wx + cellW * 0.5 - 1, winY, 2, winH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Crisp Chinese building signboard texture.
 */
export function createSignTexture(
  text: string,
  bgColor = '#ffffff',
  textColor = '#b9342c',
  borderColor = '#b9342c',
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 116);

  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = text.length > 8 ? 38 : text.length > 5 ? 48 : 58;
  ctx.font = `700 ${fontSize}px "Microsoft JhengHei", "Noto Sans TC", "PingFang TC", sans-serif`;
  ctx.fillText(text, 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Iconic Blue Run 400m track + central green pitch texture.
 */
export function createBlueRunTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 512);
  // Outer grass apron
  ctx.fillStyle = '#6eab60';
  ctx.fillRect(0, 0, 1024, 512);

  // Blue outer track oval
  const drawStadium = (x: number, y: number, w: number, h: number) => {
    const r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(x + r, y + h);
    ctx.arc(x + r, y + r, r, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.closePath();
  };

  drawStadium(36, 26, 952, 460);
  ctx.fillStyle = '#2b70ba';
  ctx.fill();

  // Lane markings
  ctx.strokeStyle = 'rgba(255,255,255,0.82)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const inset = 14 * i;
    drawStadium(36 + inset, 26 + inset, 952 - inset * 2, 460 - inset * 2);
    ctx.stroke();
  }

  // Inner turf pitch
  drawStadium(132, 118, 760, 276);
  ctx.fillStyle = '#53a64b';
  ctx.fill();

  // Mow stripes
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let x = 132; x < 900; x += 64) {
    ctx.fillRect(x, 118, 32, 276);
  }
  ctx.restore();

  // Soccer field lines
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 4;
  ctx.strokeRect(220, 146, 584, 220);
  ctx.beginPath();
  ctx.moveTo(512, 146);
  ctx.lineTo(512, 366);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(512, 256, 42, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Outdoor basketball court texture.
 */
export function createBasketballCourtTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 280);
  ctx.fillStyle = '#3c7a7e';
  ctx.fillRect(0, 0, 512, 280);
  ctx.fillStyle = '#c95c3f';
  ctx.fillRect(28, 22, 456, 236);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.strokeRect(28, 22, 456, 236);
  ctx.beginPath();
  ctx.moveTo(256, 22);
  ctx.lineTo(256, 258);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(256, 140, 34, 0, Math.PI * 2);
  ctx.stroke();
  // Key boxes
  ctx.strokeRect(28, 92, 92, 96);
  ctx.strokeRect(392, 92, 92, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Sunlit campus paving stone tile texture.
 */
export function createPlazaTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#ddd7ca';
  ctx.fillRect(0, 0, 256, 256);
  const tones = ['#e4ded1', '#d6d0c3', '#e0dacd', '#d3cdc0'];
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      ctx.fillStyle = tones[((x / 32) + (y / 32) * 3) % tones.length];
      ctx.fillRect(x + 1, y + 1, 30, 30);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  return tex;
}

/**
 * Soft grass texture for campus grounds.
 */
export function createGrassTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#7bb86a';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(90,150,72,0.28)' : 'rgba(155,212,120,0.22)';
    const rx = (i * 73) % 256;
    const ry = (i * 137) % 256;
    ctx.fillRect(rx, ry, 8, 8);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  return tex;
}
