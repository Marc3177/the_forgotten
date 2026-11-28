import * as THREE from 'three';

export interface ProceduralTextureSet {
  wallMap: THREE.CanvasTexture;
  wallBump: THREE.CanvasTexture;
  floorMap: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  ceilingMap: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  metalMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dustSpriteMap: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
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
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createHospitalTextures(maxAnisotropy: number): ProceduralTextureSet {
  const rand = seededRandom(41927);

  // 1. Weathered Peeling Ochre & Damp Concrete Hospital Wall (Realistic Asylum Plaster)
  const [wallCanvas, wCtx] = makeCanvas(512, 512);
  const [wallBumpCanvas, wbCtx] = makeCanvas(512, 512);

  // Upper grey weathered concrete/plaster
  const upperGrad = wCtx.createLinearGradient(0, 0, 0, 285);
  upperGrad.addColorStop(0, '#363530');
  upperGrad.addColorStop(0.65, '#4c4941');
  upperGrad.addColorStop(1, '#3d3a33');
  wCtx.fillStyle = upperGrad;
  wCtx.fillRect(0, 0, 512, 512);
  wbCtx.fillStyle = '#808080';
  wbCtx.fillRect(0, 0, 512, 512);

  // Lower ochre/mustard asylum wainscot paint (bottom 45% of wall)
  const wainscotY = 278;
  const wainGrad = wCtx.createLinearGradient(0, wainscotY, 0, 512);
  wainGrad.addColorStop(0, '#6e5f3d');
  wainGrad.addColorStop(0.55, '#5a4d31');
  wainGrad.addColorStop(1, '#2f291d');
  wCtx.fillStyle = wainGrad;
  wCtx.fillRect(0, wainscotY, 512, 512 - wainscotY);

  // Aged chair-rail grime band
  wCtx.fillStyle = 'rgba(18, 16, 12, 0.48)';
  wCtx.fillRect(0, wainscotY - 4, 512, 8);
  wbCtx.fillStyle = '#bcbcbc';
  wbCtx.fillRect(0, wainscotY - 3, 512, 5);

  // Broad damp mildew clouds & tonal plaster variation
  for (let i = 0; i < 85; i++) {
    const x = rand() * 512;
    const y = rand() * 480;
    const r = 18 + rand() * 76;
    const grad = wCtx.createRadialGradient(x, y, 2, x, y, r);
    const dark = rand() > 0.35;
    grad.addColorStop(0, dark ? 'rgba(18, 19, 17, 0.32)' : 'rgba(104, 96, 78, 0.22)');
    grad.addColorStop(1, 'rgba(18, 19, 17, 0)');
    wCtx.fillStyle = grad;
    wCtx.beginPath();
    wCtx.arc(x, y, r, 0, Math.PI * 2);
    wCtx.fill();
  }

  // Organic weathered spalling & chipped plaster patches (no cartoon black outlines!)
  for (let i = 0; i < 36; i++) {
    const px = rand() * 512;
    const py = wainscotY + 14 + rand() * (512 - wainscotY - 32);
    const rx = 10 + rand() * 32;
    const ry = 6 + rand() * 18;
    const spallGrad = wCtx.createRadialGradient(px, py, 2, px, py, Math.max(rx, ry));
    spallGrad.addColorStop(0, 'rgba(46, 44, 39, 0.82)');
    spallGrad.addColorStop(0.65, 'rgba(54, 50, 43, 0.45)');
    spallGrad.addColorStop(1, 'rgba(54, 50, 43, 0)');
    wCtx.fillStyle = spallGrad;
    wCtx.beginPath();
    wCtx.ellipse(px, py, rx, ry, (rand() - 0.5) * 0.6, 0, Math.PI * 2);
    wCtx.fill();

    wbCtx.fillStyle = 'rgba(52, 52, 52, 0.65)';
    wbCtx.beginPath();
    wbCtx.ellipse(px, py, rx * 0.75, ry * 0.75, 0, 0, Math.PI * 2);
    wbCtx.fill();
  }

  // Hairline plaster cracks
  for (let i = 0; i < 18; i++) {
    let cx = rand() * 512;
    let cy = rand() * 480;
    wCtx.strokeStyle = 'rgba(20, 18, 15, 0.35)';
    wCtx.lineWidth = 1;
    wCtx.beginPath();
    wCtx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rand() - 0.5) * 26;
      cy += 8 + rand() * 20;
      wCtx.lineTo(cx, cy);
    }
    wCtx.stroke();
  }

  // Fine plaster grain speckles
  for (let i = 0; i < 1800; i++) {
    const gx = rand() * 512;
    const gy = rand() * 512;
    const alpha = 0.04 + rand() * 0.08;
    wCtx.fillStyle = rand() > 0.5 ? `rgba(18,16,14,${alpha})` : `rgba(165,155,135,${alpha * 0.5})`;
    wCtx.fillRect(gx, gy, 2, 2);
    wbCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)';
    wbCtx.fillRect(gx, gy, 2, 2);
  }

  // Vertical water drip streaks
  for (let i = 0; i < 24; i++) {
    const dx = rand() * 512;
    const dy = rand() * 140;
    const dh = 90 + rand() * 240;
    const dripGrad = wCtx.createLinearGradient(dx, dy, dx, dy + dh);
    dripGrad.addColorStop(0, 'rgba(18, 17, 15, 0.35)');
    dripGrad.addColorStop(1, 'rgba(18, 17, 15, 0)');
    wCtx.fillStyle = dripGrad;
    wCtx.fillRect(dx, dy, 2 + rand() * 4, dh);
  }

  // 2. Grimy Hospital Linoleum Tile Floor
  const [floorCanvas, fCtx] = makeCanvas(512, 512);
  const [floorBumpCanvas, fbCtx] = makeCanvas(512, 512);
  const tileCount = 8;
  const tileSize = 512 / tileCount;

  fCtx.fillStyle = '#242523';
  fCtx.fillRect(0, 0, 512, 512);
  fbCtx.fillStyle = '#909090';
  fbCtx.fillRect(0, 0, 512, 512);

  for (let tx = 0; tx < tileCount; tx++) {
    for (let ty = 0; ty < tileCount; ty++) {
      const isAlt = (tx + ty) % 2 === 0;
      const toneShift = Math.floor((rand() - 0.5) * 16);
      const base = isAlt ? 56 + toneShift : 44 + toneShift;
      fCtx.fillStyle = `rgb(${base + 4}, ${base + 2}, ${base - 3})`;
      fCtx.fillRect(tx * tileSize + 2, ty * tileSize + 2, tileSize - 4, tileSize - 4);

      // Grout recession in bump map
      fbCtx.strokeStyle = '#303030';
      fbCtx.lineWidth = 3;
      fbCtx.strokeRect(tx * tileSize + 1, ty * tileSize + 1, tileSize - 2, tileSize - 2);

      // Occasional cracked/missing corner tile
      if (rand() < 0.18) {
        fCtx.strokeStyle = 'rgba(14, 13, 12, 0.72)';
        fCtx.lineWidth = 1.5;
        fCtx.beginPath();
        fCtx.moveTo(tx * tileSize + 8, ty * tileSize + 6);
        fCtx.lineTo(tx * tileSize + tileSize * 0.55, ty * tileSize + tileSize * 0.45);
        fCtx.lineTo(tx * tileSize + tileSize - 10, ty * tileSize + tileSize - 8);
        fCtx.stroke();
      }
    }
  }
  // Scuff marks & dark damp puddles on floor
  for (let i = 0; i < 45; i++) {
    const sx = rand() * 512;
    const sy = rand() * 512;
    const sr = 14 + rand() * 52;
    const grad = fCtx.createRadialGradient(sx, sy, 2, sx, sy, sr);
    grad.addColorStop(0, 'rgba(12, 13, 12, 0.42)');
    grad.addColorStop(1, 'rgba(12, 13, 12, 0)');
    fCtx.fillStyle = grad;
    fCtx.beginPath();
    fCtx.arc(sx, sy, sr, 0, Math.PI * 2);
    fCtx.fill();
  }

  // 3. Aged Damp Concrete Ceiling
  const [ceilCanvas, cCtx] = makeCanvas(512, 512);
  cCtx.fillStyle = '#2d2d2b';
  cCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) {
    cCtx.strokeStyle = 'rgba(12, 12, 12, 0.55)';
    cCtx.lineWidth = 3;
    cCtx.beginPath();
    cCtx.moveTo(0, i * 128);
    cCtx.lineTo(512, i * 128);
    cCtx.moveTo(i * 128, 0);
    cCtx.lineTo(i * 128, 512);
    cCtx.stroke();
  }
  for (let i = 0; i < 48; i++) {
    const cx = rand() * 512;
    const cy = rand() * 512;
    const cr = 20 + rand() * 70;
    const g = cCtx.createRadialGradient(cx, cy, 4, cx, cy, cr);
    g.addColorStop(0, 'rgba(16, 17, 15, 0.35)');
    g.addColorStop(1, 'rgba(16, 17, 15, 0)');
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.arc(cx, cy, cr, 0, Math.PI * 2);
    cCtx.fill();
  }

  // 4. Aged Dark Wood (Doors, Desks, Chairs, Benches)
  const [woodCanvas, woCtx] = makeCanvas(256, 256);
  woCtx.fillStyle = '#473424';
  woCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade = 52 + Math.floor(Math.sin(y * 0.14) * 10 + (rand() - 0.5) * 14);
    woCtx.fillStyle = `rgb(${shade + 18}, ${shade}, ${Math.max(12, shade - 16)})`;
    woCtx.fillRect(0, y, 256, 2);
  }
  for (let i = 0; i < 12; i++) {
    woCtx.fillStyle = 'rgba(18, 12, 8, 0.35)';
    woCtx.fillRect(0, rand() * 256, 256, 1 + rand() * 3);
  }

  // 5. Brushed & Rusted Medical Steel
  const [metalCanvas, mCtx] = makeCanvas(256, 256);
  mCtx.fillStyle = '#6c7278';
  mCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const v = 98 + Math.floor((rand() - 0.5) * 20);
    mCtx.fillStyle = `rgb(${v}, ${v + 3}, ${v + 6})`;
    mCtx.fillRect(0, y, 256, 1);
  }
  for (let i = 0; i < 20; i++) {
    const rx = rand() * 256;
    const ry = rand() * 256;
    const rr = 8 + rand() * 26;
    const rg = mCtx.createRadialGradient(rx, ry, 2, rx, ry, rr);
    rg.addColorStop(0, 'rgba(98, 52, 26, 0.55)');
    rg.addColorStop(1, 'rgba(98, 52, 26, 0)');
    mCtx.fillStyle = rg;
    mCtx.beginPath();
    mCtx.arc(rx, ry, rr, 0, Math.PI * 2);
    mCtx.fill();
  }

  // 6. Soft Radial Contact Shadow Disc
  const [shadowCanvas, sCtx] = makeCanvas(128, 128);
  const sGrad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  sGrad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  sGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  sGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);

  // 7. Soft Circular Dust Mote Sprite
  const [dustCanvas, dCtx] = makeCanvas(64, 64);
  const dGrad = dCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  dGrad.addColorStop(0, 'rgba(235, 226, 208, 0.9)');
  dGrad.addColorStop(0.45, 'rgba(215, 206, 188, 0.35)');
  dGrad.addColorStop(1, 'rgba(215, 206, 188, 0)');
  dCtx.fillStyle = dGrad;
  dCtx.fillRect(0, 0, 64, 64);

  const wallMap = finalizeTexture(wallCanvas, true, 2, 1, maxAnisotropy);
  const wallBump = finalizeTexture(wallBumpCanvas, false, 2, 1, maxAnisotropy);
  const floorMap = finalizeTexture(floorCanvas, true, 2, 14, maxAnisotropy);
  const floorBump = finalizeTexture(floorBumpCanvas, false, 2, 14, maxAnisotropy);
  const ceilingMap = finalizeTexture(ceilCanvas, true, 2, 12, maxAnisotropy);
  const woodMap = finalizeTexture(woodCanvas, true, 1, 1, maxAnisotropy);
  const metalMap = finalizeTexture(metalCanvas, true, 1, 1, maxAnisotropy);
  const contactShadowMap = new THREE.CanvasTexture(shadowCanvas);
  const dustSpriteMap = new THREE.CanvasTexture(dustCanvas);

  return {
    wallMap,
    wallBump,
    floorMap,
    floorBump,
    ceilingMap,
    woodMap,
    metalMap,
    contactShadowMap,
    dustSpriteMap,
    dispose: () => {
      wallMap.dispose();
      wallBump.dispose();
      floorMap.dispose();
      floorBump.dispose();
      ceilingMap.dispose();
      woodMap.dispose();
      metalMap.dispose();
      contactShadowMap.dispose();
      dustSpriteMap.dispose();
    },
  };
}
