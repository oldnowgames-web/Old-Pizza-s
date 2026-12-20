// Pizza 3D de calabresa usada na tela inicial e no letreiro da fachada (a mesma em todo lugar).
import * as THREE from 'three';

// Números pseudoaleatórios fixos: a pizza fica igual a cada abertura.
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function paint(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
const dot = (g, x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
function speckle(g, size, count, radius, minR, maxR, colors) {
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * radius;
    dot(g, size / 2 + Math.cos(a) * d, size / 2 + Math.sin(a) * d, minR + rand() * (maxR - minR), colors[i % colors.length]);
  }
}
// Disco levemente irregular, usado no queijo e nas fatias de calabresa.
function wavyDisc(radius, wave, segments = 96) {
  const geometry = new THREE.CircleGeometry(radius, segments);
  const p = geometry.attributes.position;
  for (let i = 1; i < p.count; i++) {
    const a = Math.atan2(p.getY(i), p.getX(i));
    const k = 1 + wave * (Math.sin(a * 7) * .6 + Math.sin(a * 13 + 2) * .4);
    p.setXY(i, p.getX(i) * k, p.getY(i) * k);
  }
  return geometry;
}

export function buildPizza() {
  seed = 7; // sempre a mesma pizza, em qualquer lugar do jogo
  const pizza = new THREE.Group();
  const standard = (options) => new THREE.MeshStandardMaterial({ roughness: .6, ...options });
  const add = (geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    pizza.add(mesh);
    return mesh;
  };

  // Massa e borda dourada (eixo Z aponta para a câmera).
  add(new THREE.CylinderGeometry(1.5, 1.42, .16, 72), standard({ color: 0xc9822f })).rotation.x = Math.PI / 2;
  const crustMap = paint(512, (g, s) => {
    g.fillStyle = '#e5a145'; g.fillRect(0, 0, s, s);
    speckle(g, s, 500, s * .72, 3, 13, ['rgba(150,75,20,.35)', 'rgba(255,214,130,.35)', 'rgba(120,55,15,.22)']);
  });
  add(new THREE.TorusGeometry(1.43, .17, 20, 96), standard({ map: crustMap, roughness: .55 }), 0, 0, .1);

  // Molho e muçarela derretida com manchas tostadas.
  add(new THREE.CircleGeometry(1.36, 72), standard({ color: 0xa9301d }), 0, 0, .09);
  const cheeseMap = paint(512, (g, s) => {
    g.fillStyle = '#f8dc88'; g.fillRect(0, 0, s, s);
    speckle(g, s, 170, s * .47, 8, 30, ['rgba(255,244,196,.6)', 'rgba(240,184,70,.35)']);
    speckle(g, s, 55, s * .46, 3, 14, ['rgba(190,105,30,.4)']);
  });
  add(wavyDisc(1.29, .018), standard({ map: cheeseMap, roughness: .45 }), 0, 0, .11);

  // Fatias de calabresa com borda tostada e pontinhos de gordura.
  const sliceMap = paint(128, (g, s) => {
    dot(g, 64, 64, 64, '#8e2418'); dot(g, 64, 64, 55, '#c4402b');
    speckle(g, s, 45, 50, 2, 6, ['#e88a6c', '#8f2316', '#d95c40']);
  });
  const sliceTop = standard({ map: sliceMap, roughness: .4 });
  const sliceSide = standard({ color: 0x7e2015 });
  const spots = [[-.28, .86], [.36, .91], [-.86, .43], [-.19, .31], [.33, .41], [.88, .52],
    [-.76, -.28], [.02, -.12], [.7, -.08], [-.3, -.66], [.38, -.8], [.9, -.52]];
  for (const [x, y] of spots) {
    const slice = add(new THREE.CylinderGeometry(.215, .225, .055, 32), [sliceSide, sliceTop, sliceSide], x, y, .145);
    slice.rotation.set(Math.PI / 2, rand() * Math.PI * 2, 0);
  }

  // Orégano.
  const herb = standard({ color: 0x4f6b25, roughness: .9 });
  const herbShape = new THREE.CircleGeometry(.022, 6);
  for (let i = 0; i < 90; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * 1.2;
    add(herbShape, herb, Math.cos(a) * d, Math.sin(a) * d, .18).rotation.z = rand() * 3;
  }
  return pizza;
}
