import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, anisotropy = 4): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createOakFloorTexture(anisotropy: number): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [rc, rctx] = makeCanvas(512, 512);

  ctx.fillStyle = '#6f4b32';
  ctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#a0a0a0';
  rctx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const plankH = 512 / rows;
  const shades = ['#7d5539', '#6c4830', '#855c3e', '#65422c', '#775035'];

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 128;
    for (let x = -128; x < 512; x += 256) {
      const shade = shades[(r * 3 + Math.abs(x / 256)) % shades.length];
      ctx.fillStyle = shade;
      ctx.fillRect(x + offset, r * plankH + 1, 254, plankH - 2);

      // Subtle wood grain lines
      ctx.strokeStyle = 'rgba(42, 24, 12, 0.22)';
      ctx.lineWidth = 1.2;
      for (let g = 0; g < 6; g++) {
        const gy = r * plankH + 7 + g * 9 + Math.sin(r + g) * 2;
        ctx.beginPath();
        ctx.moveTo(x + offset, gy);
        ctx.bezierCurveTo(
          x + offset + 80,
          gy + Math.sin(r * 2 + g) * 3,
          x + offset + 170,
          gy - Math.cos(r + g) * 3,
          x + offset + 254,
          gy,
        );
        ctx.stroke();
      }

      // Roughness variation per plank
      const rv = 118 + ((r * 17 + Math.abs(x)) % 48);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x + offset, r * plankH + 1, 254, plankH - 2);
    }
    // Seam
    ctx.fillStyle = 'rgba(30, 18, 10, 0.55)';
    ctx.fillRect(0, r * plankH, 512, 2);
  }

  const map = configureTexture(c, 3, 2, anisotropy);
  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 2);
  roughnessMap.anisotropy = anisotropy;
  return { map, roughnessMap };
}

export function createDeckTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#4f3b31';
  ctx.fillRect(0, 0, 512, 512);
  const planks = 10;
  const h = 512 / planks;
  for (let i = 0; i < planks; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#5c463b' : '#533e34';
    ctx.fillRect(0, i * h + 2, 512, h - 4);
    ctx.fillStyle = 'rgba(20, 14, 12, 0.5)';
    ctx.fillRect(0, i * h, 512, 3);
    ctx.strokeStyle = 'rgba(220, 232, 248, 0.06)';
    ctx.beginPath();
    ctx.moveTo(0, i * h + 8);
    ctx.lineTo(512, i * h + 10);
    ctx.stroke();
  }
  return configureTexture(c, 1, 2, anisotropy);
}

export function createNordicRugTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 384);
  ctx.fillStyle = '#dfd6c7';
  ctx.fillRect(0, 0, 512, 384);

  // Subtle woven noise
  for (let y = 0; y < 384; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(130, 110, 90, 0.07)' : 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(0, y, 512, 2);
  }

  // Border frame in muted cranberry & pine
  ctx.strokeStyle = '#7e2f33';
  ctx.lineWidth = 18;
  ctx.strokeRect(20, 20, 472, 344);

  ctx.strokeStyle = '#2d4b3c';
  ctx.lineWidth = 6;
  ctx.strokeRect(42, 42, 428, 300);

  // Central geometric Nordic diamonds
  const cx = 256;
  const cy = 192;
  for (let i = -2; i <= 2; i++) {
    const dx = cx + i * 74;
    ctx.fillStyle = i % 2 === 0 ? '#7e2f33' : '#2d4b3c';
    ctx.beginPath();
    ctx.moveTo(dx, cy - 42);
    ctx.lineTo(dx + 28, cy);
    ctx.lineTo(dx, cy + 42);
    ctx.lineTo(dx - 28, cy);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#dfd6c7';
    ctx.beginPath();
    ctx.moveTo(dx, cy - 18);
    ctx.lineTo(dx + 12, cy);
    ctx.lineTo(dx, cy + 18);
    ctx.lineTo(dx - 12, cy);
    ctx.closePath();
    ctx.fill();
  }

  // Corner snowflakes
  const corners = [
    [82, 82],
    [430, 82],
    [82, 302],
    [430, 302],
  ];
  ctx.strokeStyle = '#7e2f33';
  ctx.lineWidth = 4;
  for (const [sx, sy] of corners) {
    for (let a = 0; a < 4; a++) {
      const ang = (a * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(sx - Math.cos(ang) * 16, sy - Math.sin(ang) * 16);
      ctx.lineTo(sx + Math.cos(ang) * 16, sy + Math.sin(ang) * 16);
      ctx.stroke();
    }
  }

  return configureTexture(c, 1, 1, anisotropy);
}

export function createPlaidQuiltTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#8b2f35';
  ctx.fillRect(0, 0, 512, 512);

  // Cream & pine tartan stripes
  for (let i = 0; i < 512; i += 64) {
    ctx.fillStyle = 'rgba(235, 226, 210, 0.25)';
    ctx.fillRect(i, 0, 14, 512);
    ctx.fillRect(0, i, 512, 14);

    ctx.fillStyle = 'rgba(38, 70, 54, 0.42)';
    ctx.fillRect(i + 28, 0, 18, 512);
    ctx.fillRect(0, i + 28, 512, 18);

    ctx.fillStyle = 'rgba(218, 174, 98, 0.35)';
    ctx.fillRect(i + 6, 0, 3, 512);
    ctx.fillRect(0, i + 6, 512, 3);
  }
  return configureTexture(c, 2, 2, anisotropy);
}

export function createWallpaperTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#cfc6b8');
  grad.addColorStop(1, '#c0b6a6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Soft vertical linen stripes
  for (let x = 0; x < 512; x += 32) {
    ctx.fillStyle = 'rgba(255, 250, 240, 0.09)';
    ctx.fillRect(x, 0, 14, 512);
  }
  // Tiny subtle warm dots
  ctx.fillStyle = 'rgba(90, 74, 60, 0.04)';
  for (let i = 0; i < 400; i++) {
    ctx.fillRect((i * 73) % 512, (i * 139) % 512, 2, 2);
  }
  return configureTexture(c, 3, 1, anisotropy);
}

export function createBrickTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#3b3230';
  ctx.fillRect(0, 0, 256, 256);
  const rows = 8;
  const bh = 256 / rows;
  const tones = ['#7d463a', '#6d3c32', '#8a4f42', '#734036'];
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * 32;
    for (let x = -32; x < 256; x += 64) {
      ctx.fillStyle = tones[(r + Math.abs(x / 64)) % tones.length];
      ctx.fillRect(x + off + 2, r * bh + 2, 60, bh - 4);
    }
  }
  return configureTexture(c, 2, 2, anisotropy);
}

export function createMoonTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const g = ctx.createRadialGradient(230, 220, 30, 256, 256, 256);
  g.addColorStop(0, '#fffdf5');
  g.addColorStop(0.55, '#eef2fa');
  g.addColorStop(1, '#c5d2eb');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // Soft lunar maria craters
  const craters = [
    [160, 175, 58, 0.14],
    [290, 150, 42, 0.1],
    [225, 290, 68, 0.12],
    [340, 275, 52, 0.13],
    [140, 315, 34, 0.09],
    [255, 200, 28, 0.08],
    [365, 195, 24, 0.08],
    [195, 115, 32, 0.07],
  ];
  for (const [x, y, r, alpha] of craters) {
    const cg = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
    cg.addColorStop(0, `rgba(120, 136, 170, ${alpha})`);
    cg.addColorStop(1, 'rgba(120, 136, 170, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureTexture(c, 1, 1, anisotropy);
}

export function createMoonHaloTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 128);
  g.addColorStop(0, 'rgba(235, 244, 255, 0.85)');
  g.addColorStop(0.28, 'rgba(195, 218, 255, 0.38)');
  g.addColorStop(0.65, 'rgba(130, 165, 235, 0.12)');
  g.addColorStop(1, 'rgba(90, 125, 205, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftGlowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, 'rgba(255, 232, 165, 0.95)');
  g.addColorStop(0.35, 'rgba(255, 195, 95, 0.35)');
  g.addColorStop(1, 'rgba(255, 180, 75, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDefaultFrameTexture(title: string, subtitle: string, variant: 'sofa' | 'bed' | 'balcony'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 360);

  if (variant === 'sofa') {
    const g = ctx.createLinearGradient(0, 0, 0, 360);
    g.addColorStop(0, '#1f2842');
    g.addColorStop(0.6, '#39466a');
    g.addColorStop(1, '#c9d6e8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 360);

    // Soft full moon silhouette
    ctx.fillStyle = '#fff9ea';
    ctx.beginPath();
    ctx.arc(375, 108, 42, 0, Math.PI * 2);
    ctx.fill();

    // Snowy hills
    ctx.fillStyle = '#dde5f2';
    ctx.beginPath();
    ctx.moveTo(0, 265);
    ctx.quadraticCurveTo(140, 200, 290, 250);
    ctx.quadraticCurveTo(420, 220, 512, 260);
    ctx.lineTo(512, 360);
    ctx.lineTo(0, 360);
    ctx.closePath();
    ctx.fill();

    // Pine silhouettes
    ctx.fillStyle = '#243a35';
    const trees = [
      [85, 255, 42],
      [130, 265, 32],
      [430, 268, 36],
    ];
    for (const [tx, ty, ts] of trees) {
      ctx.beginPath();
      ctx.moveTo(tx, ty - ts * 2.1);
      ctx.lineTo(tx - ts, ty);
      ctx.lineTo(tx + ts, ty);
      ctx.closePath();
      ctx.fill();
    }
  } else if (variant === 'bed') {
    ctx.fillStyle = '#f2e8dc';
    ctx.fillRect(0, 0, 512, 360);
    // Minimalist rose & tulip botanical print
    ctx.strokeStyle = '#3b5d44';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(220, 315);
    ctx.quadraticCurveTo(205, 200, 225, 130);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(285, 315);
    ctx.quadraticCurveTo(300, 210, 285, 145);
    ctx.stroke();

    // Rose bloom
    ctx.fillStyle = '#b43f4a';
    ctx.beginPath();
    ctx.arc(225, 122, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d9767f';
    ctx.beginPath();
    ctx.arc(220, 118, 16, 0, Math.PI * 2);
    ctx.fill();

    // Tulip bloom
    ctx.fillStyle = '#d98892';
    ctx.beginPath();
    ctx.ellipse(285, 135, 22, 30, 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const g = ctx.createLinearGradient(0, 0, 512, 360);
    g.addColorStop(0, '#2c4138');
    g.addColorStop(1, '#182420');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 360);

    // Wreath ring
    ctx.strokeStyle = '#4e7a61';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.arc(256, 152, 74, 0, Math.PI * 2);
    ctx.stroke();

    // Berries
    ctx.fillStyle = '#c84b4b';
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.arc(256 + Math.cos(ang) * 74, 152 + Math.sin(ang) * 74, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Soft bottom caption scrim
  ctx.fillStyle = 'rgba(20, 16, 22, 0.52)';
  ctx.fillRect(0, 290, 512, 70);
  ctx.fillStyle = '#f6efe5';
  ctx.font = '600 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 322);
  ctx.fillStyle = 'rgba(246, 239, 229, 0.8)';
  ctx.font = '400 14px system-ui, sans-serif';
  ctx.fillText(subtitle, 256, 344);

  return configureTexture(c, 1, 1, 4);
}

export function createAvatarFaceTexture(skinColor: string, happy = false): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = skinColor;
  ctx.fillRect(0, 0, 256, 128);

  // Rosy cheeks
  ctx.fillStyle = 'rgba(232, 128, 128, 0.34)';
  ctx.beginPath();
  ctx.ellipse(84, 76, 15, 9, 0, 0, Math.PI * 2);
  ctx.ellipse(172, 76, 15, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  if (happy) {
    // Closed smiling arcs ^ ^
    ctx.strokeStyle = '#2a1f1e';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(98, 58, 10, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(158, 58, 10, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else {
    // Expressive glossy dark eyes
    for (const ex of [98, 158]) {
      ctx.fillStyle = '#241b1a';
      ctx.beginPath();
      ctx.ellipse(ex, 56, 7.5, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 2.4, 52.5, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Soft eyebrows
  ctx.strokeStyle = 'rgba(55, 36, 28, 0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(86, 39);
  ctx.quadraticCurveTo(98, 35, 110, 39);
  ctx.moveTo(146, 39);
  ctx.quadraticCurveTo(158, 35, 170, 39);
  ctx.stroke();

  // Cute smile
  ctx.strokeStyle = '#8b4b48';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(128, 72, 12, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNameTagTexture(name: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(18, 15, 22, 0.72)';
  const r = 18;
  ctx.beginPath();
  ctx.roundRect(16, 12, 224, 40, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244, 239, 230, 0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#f8f2e8';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 16), 128, 33);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createHeartTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64);
  ctx.clearRect(0, 0, 64, 64);
  ctx.fillStyle = '#f07186';
  ctx.beginPath();
  ctx.moveTo(32, 54);
  ctx.bezierCurveTo(6, 36, 4, 14, 20, 12);
  ctx.bezierCurveTo(27, 11, 32, 18, 32, 22);
  ctx.bezierCurveTo(32, 18, 37, 11, 44, 12);
  ctx.bezierCurveTo(60, 14, 58, 36, 32, 54);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
