import * as THREE from 'three';

export interface TextureBundle {
  apronAlbedo: THREE.CanvasTexture;
  apronRoughnessDry: THREE.CanvasTexture;
  apronRoughnessWet: THREE.CanvasTexture;
  apronBump: THREE.CanvasTexture;
  runwayAlbedo: THREE.CanvasTexture;
  tailLogoA320: THREE.CanvasTexture;
  tailLogoA321: THREE.CanvasTexture;
  warningStripe: THREE.CanvasTexture;
  radialShadow: THREE.CanvasTexture;
  bayMarkings: Map<string, THREE.CanvasTexture>;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context for procedural airport textures');
  }
  return [canvas, ctx];
}

function seededNoise(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createApronTextures(maxAnisotropy: number): TextureBundle {
  const disposableTextures: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(tex: T): T => {
    disposableTextures.push(tex);
    return tex;
  };

  // 1. Concrete / Asphalt Apron Slab Albedo (512x512 repeating)
  const [albedoCanvas, aCtx] = makeCanvas(512, 512);
  aCtx.fillStyle = '#4c5159';
  aCtx.fillRect(0, 0, 512, 512);

  const randA = seededNoise(104729);
  for (let i = 0; i < 4800; i++) {
    const x = randA() * 512;
    const y = randA() * 512;
    const size = 1 + randA() * 2.5;
    const shade = 68 + Math.floor(randA() * 24);
    aCtx.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + 7})`;
    aCtx.fillRect(x, y, size, size);
  }

  aCtx.strokeStyle = 'rgba(20, 24, 30, 0.55)';
  aCtx.lineWidth = 2;
  for (let g = 0; g <= 512; g += 128) {
    aCtx.beginPath();
    aCtx.moveTo(g, 0);
    aCtx.lineTo(g, 512);
    aCtx.stroke();
    aCtx.beginPath();
    aCtx.moveTo(0, g);
    aCtx.lineTo(512, g);
    aCtx.stroke();
  }

  for (let s = 0; s < 16; s++) {
    aCtx.fillStyle = `rgba(26, 28, 32, ${0.05 + randA() * 0.08})`;
    aCtx.fillRect(randA() * 512, randA() * 512, 14 + randA() * 44, 4 + randA() * 14);
  }

  const apronAlbedo = track(new THREE.CanvasTexture(albedoCanvas));
  apronAlbedo.colorSpace = THREE.SRGBColorSpace;
  apronAlbedo.wrapS = THREE.RepeatWrapping;
  apronAlbedo.wrapT = THREE.RepeatWrapping;
  apronAlbedo.repeat.set(44, 24);
  apronAlbedo.anisotropy = maxAnisotropy;

  // 2. Dry Roughness Map
  const [dryCanvas, dCtx] = makeCanvas(512, 512);
  dCtx.fillStyle = '#cfcfcf';
  dCtx.fillRect(0, 0, 512, 512);
  const randD = seededNoise(8817);
  for (let i = 0; i < 3200; i++) {
    const v = 185 + Math.floor(randD() * 55);
    dCtx.fillStyle = `rgb(${v},${v},${v})`;
    dCtx.fillRect(randD() * 512, randD() * 512, 2 + randD() * 3, 2 + randD() * 3);
  }
  const apronRoughnessDry = track(new THREE.CanvasTexture(dryCanvas));
  apronRoughnessDry.wrapS = THREE.RepeatWrapping;
  apronRoughnessDry.wrapT = THREE.RepeatWrapping;
  apronRoughnessDry.repeat.set(44, 24);
  apronRoughnessDry.anisotropy = maxAnisotropy;

  // 3. Wet Monsoon Roughness Map
  const [wetCanvas, wCtx] = makeCanvas(512, 512);
  wCtx.fillStyle = '#5c5c5c';
  wCtx.fillRect(0, 0, 512, 512);
  const randW = seededNoise(44921);
  for (let p = 0; p < 28; p++) {
    const px = randW() * 512;
    const py = randW() * 512;
    const pr = 22 + randW() * 68;
    const grad = wCtx.createRadialGradient(px, py, pr * 0.1, px, py, pr);
    grad.addColorStop(0, 'rgba(18, 18, 18, 0.95)');
    grad.addColorStop(0.65, 'rgba(38, 38, 38, 0.72)');
    grad.addColorStop(1, 'rgba(92, 92, 92, 0)');
    wCtx.fillStyle = grad;
    wCtx.beginPath();
    wCtx.arc(px, py, pr, 0, Math.PI * 2);
    wCtx.fill();
  }
  const apronRoughnessWet = track(new THREE.CanvasTexture(wetCanvas));
  apronRoughnessWet.wrapS = THREE.RepeatWrapping;
  apronRoughnessWet.wrapT = THREE.RepeatWrapping;
  apronRoughnessWet.repeat.set(18, 10);
  apronRoughnessWet.anisotropy = maxAnisotropy;

  // 4. Bump Map
  const [bumpCanvas, bCtx] = makeCanvas(512, 512);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, 512, 512);
  const randB = seededNoise(9913);
  for (let i = 0; i < 3400; i++) {
    const v = 120 + Math.floor(randB() * 50);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(randB() * 512, randB() * 512, 2, 2);
  }
  bCtx.strokeStyle = '#303030';
  bCtx.lineWidth = 3;
  for (let g = 0; g <= 512; g += 128) {
    bCtx.beginPath();
    bCtx.moveTo(g, 0);
    bCtx.lineTo(g, 512);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, g);
    bCtx.lineTo(512, g);
    bCtx.stroke();
  }
  const apronBump = track(new THREE.CanvasTexture(bumpCanvas));
  apronBump.wrapS = THREE.RepeatWrapping;
  apronBump.wrapT = THREE.RepeatWrapping;
  apronBump.repeat.set(44, 24);
  apronBump.anisotropy = maxAnisotropy;

  // 5. RWY 07/25 Full Aeronautical Runway Texture (2048 x 256)
  const [rwyCanvas, rCtx] = makeCanvas(2048, 256);
  rCtx.fillStyle = '#252930';
  rCtx.fillRect(0, 0, 2048, 256);
  const randR = seededNoise(77321);
  for (let i = 0; i < 6000; i++) {
    const shade = 30 + Math.floor(randR() * 18);
    rCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
    rCtx.fillRect(randR() * 2048, randR() * 256, 3, 2);
  }
  // Rubber skid marks in touchdown zones
  const drawSkids = (cx: number) => {
    const grad = rCtx.createRadialGradient(cx, 128, 12, cx, 128, 150);
    grad.addColorStop(0, 'rgba(10, 12, 15, 0.7)');
    grad.addColorStop(1, 'rgba(10, 12, 15, 0)');
    rCtx.fillStyle = grad;
    rCtx.fillRect(cx - 170, 50, 340, 156);
  };
  drawSkids(330);
  drawSkids(1718);

  // Side edge white stripes
  rCtx.fillStyle = '#e2e8f0';
  rCtx.fillRect(20, 12, 2008, 6);
  rCtx.fillRect(20, 238, 2008, 6);

  // Threshold Piano Keys (West = 07, East = 25)
  for (let k = 0; k < 8; k++) {
    const ky = 28 + k * 26;
    rCtx.fillRect(36, ky, 52, 14);
    rCtx.fillRect(1960, ky, 52, 14);
  }

  // Runway Designators ("07" on West, "25" on East)
  rCtx.save();
  rCtx.fillStyle = '#f8fafc';
  rCtx.font = '700 62px "Plus Jakarta Sans", sans-serif';
  rCtx.textAlign = 'center';
  rCtx.textBaseline = 'middle';
  rCtx.translate(148, 128);
  rCtx.rotate(Math.PI / 2);
  rCtx.fillText('07', 0, 0);
  rCtx.restore();

  rCtx.save();
  rCtx.fillStyle = '#f8fafc';
  rCtx.font = '700 62px "Plus Jakarta Sans", sans-serif';
  rCtx.textAlign = 'center';
  rCtx.textBaseline = 'middle';
  rCtx.translate(1900, 128);
  rCtx.rotate(-Math.PI / 2);
  rCtx.fillText('25', 0, 0);
  rCtx.restore();

  // Touchdown zone bars & Aiming Point blocks
  rCtx.fillStyle = '#f8fafc';
  rCtx.fillRect(320, 54, 72, 22);
  rCtx.fillRect(320, 180, 72, 22);
  rCtx.fillRect(1656, 54, 72, 22);
  rCtx.fillRect(1656, 180, 72, 22);

  // Dashed Centerline
  for (let cx = 210; cx < 1830; cx += 56) {
    rCtx.fillRect(cx, 124, 34, 8);
  }

  const runwayAlbedo = track(new THREE.CanvasTexture(rwyCanvas));
  runwayAlbedo.colorSpace = THREE.SRGBColorSpace;
  runwayAlbedo.anisotropy = maxAnisotropy;

  // 6. Tail Logo Textures
  const buildTailTexture = (primary: string, accent: string, code: string): THREE.CanvasTexture => {
    const [tc, tCtx] = makeCanvas(256, 256);
    tCtx.fillStyle = primary;
    tCtx.fillRect(0, 0, 256, 256);

    tCtx.fillStyle = accent;
    tCtx.beginPath();
    tCtx.moveTo(0, 210);
    tCtx.bezierCurveTo(95, 165, 145, 95, 256, 28);
    tCtx.lineTo(256, 94);
    tCtx.bezierCurveTo(160, 150, 110, 200, 18, 256);
    tCtx.closePath();
    tCtx.fill();

    tCtx.strokeStyle = 'rgba(255,255,255,0.85)';
    tCtx.lineWidth = 5;
    tCtx.beginPath();
    tCtx.moveTo(10, 224);
    tCtx.bezierCurveTo(110, 174, 158, 108, 256, 48);
    tCtx.stroke();

    tCtx.fillStyle = '#ffffff';
    tCtx.font = '700 32px "Plus Jakarta Sans", sans-serif';
    tCtx.textAlign = 'center';
    tCtx.fillText(code, 134, 198);

    const tex = track(new THREE.CanvasTexture(tc));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    return tex;
  };

  const tailLogoA320 = buildTailTexture('#0c3b7a', '#f97316', 'MAA');
  const tailLogoA321 = buildTailTexture('#7c172c', '#eab308', 'SIA');

  // 7. Warning Stripes
  const [stCanvas, sCtx] = makeCanvas(128, 128);
  sCtx.fillStyle = '#eab308';
  sCtx.fillRect(0, 0, 128, 128);
  sCtx.fillStyle = '#18181b';
  for (let i = -128; i < 256; i += 32) {
    sCtx.beginPath();
    sCtx.moveTo(i, 0);
    sCtx.lineTo(i + 16, 0);
    sCtx.lineTo(i - 48, 128);
    sCtx.lineTo(i - 64, 128);
    sCtx.closePath();
    sCtx.fill();
  }
  const warningStripe = track(new THREE.CanvasTexture(stCanvas));
  warningStripe.colorSpace = THREE.SRGBColorSpace;
  warningStripe.wrapS = THREE.RepeatWrapping;
  warningStripe.wrapT = THREE.RepeatWrapping;
  warningStripe.anisotropy = maxAnisotropy;

  // 8. Soft Radial Contact Shadow Texture
  const [shCanvas, shCtx] = makeCanvas(256, 256);
  const shGrad = shCtx.createRadialGradient(128, 128, 16, 128, 128, 122);
  shGrad.addColorStop(0, 'rgba(8, 10, 14, 0.58)');
  shGrad.addColorStop(0.55, 'rgba(8, 10, 14, 0.28)');
  shGrad.addColorStop(1, 'rgba(8, 10, 14, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 256, 256);
  const radialShadow = track(new THREE.CanvasTexture(shCanvas));

  const bayMarkings = new Map<string, THREE.CanvasTexture>();

  return {
    apronAlbedo,
    apronRoughnessDry,
    apronRoughnessWet,
    apronBump,
    runwayAlbedo,
    tailLogoA320,
    tailLogoA321,
    warningStripe,
    radialShadow,
    bayMarkings,
    dispose: () => {
      for (const tex of disposableTextures) tex.dispose();
      for (const tex of Array.from(bayMarkings.values())) tex.dispose();
      bayMarkings.clear();
    },
  };
}

/**
 * Generates ICAO stand decal where Top of Canvas = Nose Direction (-Z in stand local space)
 * and Bottom of Canvas = Entry / Taxi Lane H side (+Z in stand local space).
 * When the bay mesh is rotated by headingRad = Math.PI for South Terminal bays,
 * the text label stays upright relative to the stand nose!
 */
export function getOrCreateBayMarkingTexture(
  bundle: TextureBundle,
  bayNumber: number,
  subLabel: string | undefined,
  maxAnisotropy: number,
  isHeroBay: boolean
): THREE.CanvasTexture {
  const key = `${bayNumber}-${subLabel ?? 'std'}-${isHeroBay ? 'hero' : 'std'}`;
  const existing = bundle.bayMarkings.get(key);
  if (existing) return existing;

  const W = isHeroBay ? 1024 : 512;
  const H = isHeroBay ? 1024 : 512;
  const [canvas, ctx] = makeCanvas(W, H);
  const s = W / 1024;
  ctx.clearRect(0, 0, W, H);

  // Red/White ERA Safety Envelope
  const eraX = 112 * s;
  const eraY = 126 * s;
  const eraW = 800 * s;
  const eraH = 740 * s;

  ctx.strokeStyle = 'rgba(220, 38, 38, 0.88)';
  ctx.lineWidth = 10 * s;
  ctx.setLineDash([28 * s, 16 * s]);
  ctx.strokeRect(eraX, eraY, eraW, eraH);

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.lineWidth = 4 * s;
  ctx.setLineDash([16 * s, 28 * s]);
  ctx.strokeRect(eraX - 8 * s, eraY - 8 * s, eraW + 16 * s, eraH + 16 * s);
  ctx.setLineDash([]);

  // Wingtip Clearance Inner Boundary
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
  ctx.lineWidth = 5 * s;
  ctx.setLineDash([18 * s, 14 * s]);
  ctx.strokeRect(148 * s, 320 * s, 728 * s, 280 * s);
  ctx.setLineDash([]);

  const drawStagingBox = (bx: number, by: number, bw: number, bh: number, label: string) => {
    ctx.fillStyle = 'rgba(234, 179, 8, 0.14)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 6 * s;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.fillStyle = '#facc15';
    ctx.font = `700 ${Math.round(22 * s)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(label, bx + bw / 2, by + bh / 2 + 8 * s);
  };

  drawStagingBox(668 * s, 166 * s, 136 * s, 96 * s, 'GPU 400Hz');
  drawStagingBox(688 * s, 598 * s, 142 * s, 118 * s, 'BELT / ULD');
  drawStagingBox(206 * s, 166 * s, 126 * s, 94 * s, 'TUG STG');

  // Wheel Chock Zones
  const drawChockZone = (cx: number, cy: number, cw: number, ch: number) => {
    ctx.fillStyle = 'rgba(249, 115, 22, 0.22)';
    ctx.fillRect(cx - cw / 2, cy - ch / 2, cw, ch);
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 4 * s;
    ctx.strokeRect(cx - cw / 2, cy - ch / 2, cw, ch);
  };
  drawChockZone(512 * s, 290 * s, 46 * s, 42 * s);
  drawChockZone(418 * s, 496 * s, 54 * s, 48 * s);
  drawChockZone(606 * s, 496 * s, 54 * s, 48 * s);

  // Yellow Center Lead-In Line
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 22 * s;
  ctx.beginPath();
  ctx.moveTo(512 * s, 165 * s);
  ctx.lineTo(512 * s, 1020 * s);
  ctx.stroke();

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 12 * s;
  ctx.beginPath();
  ctx.moveTo(512 * s, 170 * s);
  ctx.lineTo(512 * s, 1020 * s);
  ctx.stroke();

  // A321 & A320 Stop Bars
  const drawStopBar = (yPos: number, label: string) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(444 * s, yPos - 9 * s, 136 * s, 18 * s);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(448 * s, yPos - 5 * s, 128 * s, 10 * s);
    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 ${Math.round(22 * s)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(label, 434 * s, yPos + 7 * s);
  };
  drawStopBar(236 * s, 'A321');
  drawStopBar(290 * s, 'A320');

  // Stand Designator Pad ("PB 24", "PB 47", etc.)
  ctx.fillStyle = '#111827';
  ctx.fillRect(386 * s, 28 * s, 252 * s, 96 * s);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 6 * s;
  ctx.strokeRect(386 * s, 28 * s, 252 * s, 96 * s);

  ctx.fillStyle = '#facc15';
  ctx.font = `700 ${Math.round(52 * s)}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(`PB ${bayNumber}`, 512 * s, 90 * s);

  if (subLabel) {
    ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
    ctx.font = `600 ${Math.round(22 * s)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(subLabel, 126 * s, 910 * s);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  bundle.bayMarkings.set(key, tex);
  return tex;
}
