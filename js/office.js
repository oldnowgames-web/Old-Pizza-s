import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Mesa (Quaternius) e computador (Poly by Google) do terminal administrativo.
// Os modelos vêm em escalas diferentes, então são normalizados por caixa envolvente.
const loader = new GLTFLoader();
const cache = new Map();
function load(name) {
  if (!cache.has(name)) cache.set(name, loader.loadAsync(new URL(`../assets/models/office/${name}.glb`, import.meta.url).href));
  return cache.get(name);
}

function prepare(gltf) {
  const model = gltf.scene.clone(true);
  model.traverse((part) => {
    if (part.isMesh) { part.castShadow = true; part.receiveShadow = true; }
  });
  return model;
}

// Telinha do monitor: o modelo só tem a tela cinza lisa, então uma placa emissiva
// (coordenadas do próprio modelo: 364 x 203, rente à frente do painel) faz a tela "acesa".
function makeScreen() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 288;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 288);
  bg.addColorStop(0, '#12332b'); bg.addColorStop(1, '#0b1f1b');
  g.fillStyle = bg; g.fillRect(0, 0, 512, 288);
  g.fillStyle = '#1f6b4f'; g.fillRect(0, 0, 512, 26);
  g.fillStyle = '#d8f5e6'; g.font = 'bold 15px monospace'; g.fillText('OLD PIZZA’S · ADMINISTRAÇÃO', 12, 18);
  g.fillStyle = '#3fd493';
  g.font = '14px monospace';
  ['> estoque ........ ok', '> fornecedores ... 3 pedidos', '> equipe .......... 4 ativos', '> caixa ........... R$ 500,00'].forEach((t, i) => g.fillText(t, 20, 70 + i * 26));
  g.fillStyle = 'rgba(0,0,0,.16)';
  for (let y = 0; y < 288; y += 3) g.fillRect(0, y, 512, 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: .75, roughness: .25 });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(364, 203), mat);
  plane.position.set(0, 170.3, 11.8);
  return plane;
}

/**
 * Monta mesa + computador no grupo do terminal. O grupo está girado: +Z local é a frente
 * (onde o jogador fica) e -Z local é a parede. Devolve uma promessa que resolve quando
 * tudo carregou; se falhar, `onFail` roda e o chamador mantém o visual antigo.
 */
export function loadAdminOffice(group, { width = 1.7, backZ = -.34, centerX = .05 } = {}) {
  return Promise.all([load('desk'), load('computer')]).then(([deskGltf, pcGltf]) => {
    const office = new THREE.Group();
    office.name = 'Mesa e computador (GLB)';

    const desk = prepare(deskGltf);
    const db = new THREE.Box3().setFromObject(desk);
    const ds = width / (db.max.x - db.min.x);
    desk.scale.multiplyScalar(ds);
    desk.position.set(centerX - ((db.min.x + db.max.x) / 2) * ds, -db.min.y * ds, backZ - db.min.z * ds);
    office.add(desk);
    const deskTop = (db.max.y - db.min.y) * ds;

    const pc = prepare(pcGltf);
    pc.add(makeScreen());
    const pb = new THREE.Box3().setFromObject(pc);
    const ps = .0013;
    pc.scale.multiplyScalar(ps);
    const pcBackZ = backZ + .05;
    pc.position.set(centerX - .12 - ((pb.min.x + pb.max.x) / 2) * ps, deskTop - pb.min.y * ps + .002, pcBackZ - pb.min.z * ps);
    office.add(pc);

    group.add(office);
    return office;
  });
}
