// Três painéis de cardápio no alto do balcão, virados para o cliente.
// Fotos opcionais: assets/menu/pizza1.jpg ... pizza6.jpg (mesma ordem do cardápio).
import * as THREE from 'three';
import { RECIPE_PRICES_CENTS } from './orders.js';

const money = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const TOPPINGS = [['#a82a1c'], ['#c4453a', '#7a3a22', '#222'], ['#8d6a4f', '#2f8a3a', '#222'],
  ['#c4453a', '#222'], ['#a82a1c', '#8d6a4f', '#7a3a22'], ['#c4453a', '#2f8a3a', '#222', '#7a3a22']];

// Desenha uma pizza com borda tostada, queijo manchado e coberturas.
function drawPizza(colors) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const dot = (x, y, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  const spread = (n, max, paint) => {
    for (let i = 0; i < n; i++) {
      const a = i * 2.4;
      const r = Math.sqrt((i + .5) / n) * max;
      paint(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, i);
    }
  };
  dot(128, 128, 124, '#b8732c');
  dot(128, 128, 116, '#dc9c45');
  dot(128, 128, 105, '#c23b1e');
  dot(128, 128, 99, '#f3c35a');
  spread(60, 90, (x, y, i) => dot(x, y, 7 + (i % 5) * 2, i % 3 ? '#ffdc7a' : '#e0962f'));
  spread(22, 84, (x, y, i) => {
    const fill = colors[i % colors.length];
    dot(x, y, fill === '#222' ? 8 : 15, fill);
    dot(x - 3, y - 3, 3, 'rgba(255,255,255,.3)');
  });
  return c;
}

export function createMenuBoard(parent) {
  const items = Object.entries(RECIPE_PRICES_CENTS).map(([name, cents], i) => {
    const item = { name, price: money(cents), art: drawPizza(TOPPINGS[i % TOPPINGS.length]) };
    const photo = new Image();
    photo.onload = () => { item.art = photo; };
    photo.src = `assets/menu/pizza${i + 1}.jpg`;
    return item;
  });

  // Painéis no alto, estilo lanchonete: moldura fina e telas quase encostadas.
  const dark = new THREE.MeshStandardMaterial({ color: 0x14100d, roughness: .6 });
  const screens = [-1.4, 0, 1.4].map((x) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 288;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.36, .765), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    screen.position.z = .04;
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.39, .795, .07), dark);
    // Tela e moldura giram juntas: o topo avança e a face olha um pouco para baixo.
    const tv = new THREE.Group();
    tv.position.set(x, 2.5, .09);
    tv.rotation.x = THREE.MathUtils.degToRad(12);
    tv.add(screen, body);
    parent.add(tv);
    return { ctx: canvas.getContext('2d'), texture };
  });

  const text = (g, value, x, y, size, color = '#fff6e6', align = 'center') => {
    g.fillStyle = color;
    g.font = `bold ${size}px sans-serif`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillText(value, x, y);
  };
  const RED = '#c4160f';
  const YELLOW = '#ffc20e';
  const INK = '#1d1712';
  const header = (g, title) => {
    g.fillStyle = '#fffaf0';
    g.fillRect(0, 0, 512, 288);
    g.fillStyle = RED;
    g.fillRect(0, 0, 512, 52);
    g.fillStyle = YELLOW;
    g.fillRect(0, 52, 512, 6);
    text(g, title, 256, 27, 30);
  };
  const badge = (g, number, x, y) => {
    g.fillStyle = YELLOW;
    g.beginPath();
    g.arc(x, y, 18, 0, Math.PI * 2);
    g.fill();
    text(g, String(number), x, y + 1, 23, INK);
  };
  // Três pizzas por tela: foto grande, número, nome e preço.
  const column = (g, item, number, x, highlight) => {
    if (highlight) { g.fillStyle = '#ffe9a6'; g.fillRect(x - 81, 64, 162, 218); }
    const size = highlight ? 146 : 134;
    g.drawImage(item.art, x - size / 2, 144 - size / 2, size, size);
    badge(g, number, x - 58, 86);
    text(g, item.name.replace(/^Pizza (de )?/, ''), x, 232, item.name.length > 16 ? 19 : 25, INK);
    text(g, item.price, x, 264, 28, RED);
  };

  let last = -1;
  return (time) => {
    if (time - last < .2) return;
    last = time;
    const [left, middle, right] = screens.map((s) => s.ctx);
    const active = Math.floor(time / 3) % items.length;

    // Telas das pontas: o cardápio numerado. O destaque passeia entre as pizzas.
    [[left, 0, 'PIZZAS'], [right, 3, 'MAIS PIZZAS']].forEach(([g, first, title]) => {
      header(g, title);
      items.slice(first, first + 3).forEach((item, i) => {
        column(g, item, first + i + 1, 90 + i * 166, first + i === active);
      });
    });

    // Tela do meio: pizza do dia (troca a cada 20 s).
    const day = Math.floor(time / 20) % items.length;
    const star = items[day];
    middle.fillStyle = RED;
    middle.fillRect(0, 0, 512, 288);
    middle.drawImage(star.art, 8, 30, 250, 250);
    text(middle, 'PIZZA DO DIA', 370, 48, 30, YELLOW);
    badge(middle, day + 1, 370, 98);
    text(middle, star.name.replace(/^Pizza (de )?/, ''), 376, 146, star.name.length > 16 ? 23 : 30);
    text(middle, star.price, 376, 206, 50, YELLOW);
    text(middle, 'PEÇA NO BALCÃO', 376, 256, 22);

    for (const s of screens) s.texture.needsUpdate = true;
  };
}
