import * as THREE from 'three';

export function makeBox(parent, size, position, material, name = '') {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function makeCylinder(parent, radiusTop, radiusBottom, height, position, material, segments = 24) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function makeWoodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#8a5735';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 110; i++) {
    const y = Math.random() * 512;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(40,20,10,.17)' : 'rgba(240,190,130,.09)';
    ctx.lineWidth = Math.random() * 3 + .4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(130, y + Math.random() * 12 - 6, 360, y + Math.random() * 12 - 6, 512, y + Math.random() * 8 - 4);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function makeTileTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#c5b9a5';
  ctx.fillRect(0, 0, 512, 512);
  const tile = 128;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#d8cebd' : '#c9bead';
      ctx.fillRect(x * tile + 2, y * tile + 2, tile - 4, tile - 4);
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      ctx.fillRect(x * tile + 5, y * tile + 5, tile - 10, 3);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.repeat.set(2, 2);
  return texture;
}

export function createLabelTexture(title, subtitle = '') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#29211a';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#b97b4c';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 240);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e9d7bd';
  ctx.font = 'bold 54px Georgia';
  ctx.fillText(title, 256, subtitle ? 112 : 147);
  if (subtitle) {
    ctx.fillStyle = '#d28a51';
    ctx.font = 'bold 23px Arial';
    ctx.fillText(subtitle, 256, 165);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}


export function createBoxLogoTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d9ac72'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(120,70,30,${Math.random() * .06})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, Math.random() * 40 + 8, 1.5);
  }
  ctx.strokeStyle = '#a8552d'; ctx.lineWidth = 10; ctx.strokeRect(22, 22, 468, 468);
  ctx.lineWidth = 3; ctx.strokeRect(40, 40, 432, 432);
  ctx.save(); ctx.translate(256, 200);
  ctx.fillStyle = '#e9a14e'; ctx.beginPath(); ctx.arc(0, 0, 96, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(0, 0, 76, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f5dc8f'; ctx.beginPath(); ctx.arc(0, 0, 66, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#a92e23';
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9; const r = i === 0 ? 0 : 38;
    ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 13, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(60,30,15,.55)'; ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath(); ctx.moveTo(-Math.cos(a) * 96, -Math.sin(a) * 96); ctx.lineTo(Math.cos(a) * 96, Math.sin(a) * 96); ctx.stroke();
  }
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5a2412'; ctx.font = 'bold 62px Georgia'; ctx.fillText('OLD PIZZA’S', 256, 370);
  ctx.fillStyle = '#a8552d'; ctx.font = 'bold 22px Arial'; ctx.fillText('FEITA COM CARINHO · FORNO A LENHA', 256, 412);
  ctx.fillStyle = '#5a2412'; ctx.font = '18px Arial'; ctx.fillText('CUIDADO · PRODUTO QUENTE', 256, 452);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createRugTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 300;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6e2a22'; ctx.fillRect(0, 0, 256, 300);
  ctx.strokeStyle = '#e4cfa6'; ctx.lineWidth = 10; ctx.strokeRect(12, 12, 232, 276);
  ctx.strokeStyle = '#2d1a14'; ctx.lineWidth = 6; ctx.strokeRect(30, 30, 196, 240);
  ctx.fillStyle = '#8a3a2c';
  for (let y = 48; y < 260; y += 28) for (let x = 48; x < 220; x += 28) {
    ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 9, y); ctx.lineTo(x, y + 9); ctx.lineTo(x - 9, y); ctx.closePath(); ctx.fill();
  }
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = `rgba(${Math.random() < .5 ? '255,235,200' : '20,8,5'},${Math.random() * .07})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 300, 2, 2);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createSubwayTexture(repeatX = 4, repeatY = 2) {
  // Azulejo "metrô" com rejunte escuro, bisel, variação de tom e pequenas trincas.
  const S = 2;
  const c = document.createElement('canvas');
  c.width = c.height = 256 * S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6f6252'; ctx.fillRect(0, 0, c.width, c.height);
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const w = 64 * S, h = 32 * S, gap = 2.5 * S;
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 5; col++) {
      const x = col * w + (row % 2 ? w / 2 : 0), y = row * h;
      const tone = (rnd() - .5) * 14;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, `rgb(${244 + tone},${236 + tone},${220 + tone})`);
      g.addColorStop(.55, `rgb(${236 + tone},${226 + tone},${206 + tone})`);
      g.addColorStop(1, `rgb(${214 + tone},${202 + tone},${180 + tone})`);
      ctx.fillStyle = g; ctx.fillRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(x + gap, y + gap, w - gap * 2, 1.6 * S);
      ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(x + gap, y + gap, 1.4 * S, h - gap * 2);
      ctx.fillStyle = 'rgba(70,52,30,.22)'; ctx.fillRect(x + gap, y + h - gap - 1.6 * S, w - gap * 2, 1.6 * S);
      ctx.fillStyle = 'rgba(70,52,30,.16)'; ctx.fillRect(x + w - gap - 1.4 * S, y + gap, 1.4 * S, h - gap * 2);
      if (rnd() > .78) {
        ctx.strokeStyle = 'rgba(90,70,45,.22)'; ctx.lineWidth = .8 * S; ctx.beginPath();
        const sx = x + gap + rnd() * (w - gap * 2), sy = y + gap;
        ctx.moveTo(sx, sy); ctx.lineTo(sx + (rnd() - .5) * 10 * S, sy + h * .4); ctx.lineTo(sx + (rnd() - .5) * 14 * S, sy + h * .75); ctx.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function createNeonTexture(text) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 300;
  const ctx = c.getContext('2d');
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 150px Oswald, Impact, sans-serif';
  ctx.shadowColor = '#ff5a2a'; ctx.shadowBlur = 38; ctx.fillStyle = '#ff7a45';
  ctx.fillText(text, 512, 150);
  ctx.shadowBlur = 16; ctx.fillText(text, 512, 150);
  ctx.shadowBlur = 0; ctx.fillStyle = '#ffe3cf'; ctx.fillText(text, 512, 150);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createPosterTexture(title, subtitle, color = '#8a2f21') {
  const c = document.createElement('canvas');
  c.width = 310; c.height = 440;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f0e2c6'; ctx.fillRect(0, 0, 310, 440);
  ctx.fillStyle = color; ctx.fillRect(14, 14, 282, 412);
  ctx.fillStyle = '#f0e2c6'; ctx.beginPath(); ctx.arc(155, 180, 92, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e9a14e'; ctx.beginPath(); ctx.arc(155, 180, 82, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(155, 180, 66, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f5dc8f'; ctx.beginPath(); ctx.arc(155, 180, 58, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2e6a3a';
  for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.ellipse(155 + Math.cos(i * 1.05) * 30, 180 + Math.sin(i * 1.05) * 30, 9, 5, i, 0, Math.PI * 2); ctx.fill(); }
  ctx.textAlign = 'center'; ctx.fillStyle = '#f0e2c6';
  ctx.font = 'bold 34px Georgia'; ctx.fillText(title, 155, 340);
  ctx.font = 'bold 15px Arial'; ctx.fillText(subtitle, 155, 380);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createDustSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
