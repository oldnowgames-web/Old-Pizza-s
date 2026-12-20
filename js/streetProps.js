import { addProp } from './cityProps.js';

// [modelo, x, y, z, rotação, tamanho, colisão [largura, profundidade, altura]]
// Os itens ficam ao lado das calçadas, fora das rotas dos pedestres.
const Q = Math.PI / 2;
const PROPS = [
  ['bus-stop', 27, 0.04, 48.7, Math.PI, [3.4], [3.4, 1.4, 2.4]],
  ['bus-sign', 30, 0.04, 48.3, 0, [0, 2.3], [0.5, 0.2, 2.3]],
  ['traffic-light', -4.95, 0, 40.5, Q, [0, 4.2], [0.35, 0.35, 3]],
  ['traffic-light', 4.95, 0, 46.5, -Q, [0, 4.2], [0.35, 0.35, 3]],
  ['stop-sign', -7, -0.11, 38.6, 0, [0, 2.1], [0.2, 0.2, 2]],
  ['stop-sign', 7, 0.04, 48.4, Math.PI, [0, 2.1], [0.2, 0.2, 2]],
  ['bench', -14, -0.11, 38.2, Math.PI, [1.7], [1.7, 0.8, 0.9]],
  ['bench', 14, -0.11, 38.2, Math.PI, [1.7], [1.7, 0.8, 0.9]],
  ['bench', 8, 0.04, 48.9, 0, [1.7], [1.7, 0.8, 0.9]],
  ['trash-can', -12, -0.11, 38.3, 0, [0, 0.9], [0.8, 0.8, 0.9]],
  ['trash-can', 16, -0.11, 38.3, 0, [0, 0.9], [0.8, 0.8, 0.9]],
  ['hydrant', 23, -0.11, 38.5, 0, [0, 0.75], [0.4, 0.4, 0.75]],
  ['mailbox', -23, -0.11, 38.4, Q, [0, 1.15], [0.7, 0.7, 1.15]],
  ['atm', 35.5, 0.04, 49.6, Math.PI, [0, 1.7], [0.8, 0.8, 1.7]],
  ['manhole', -6, 0.042, 49.8, 0, [0.8]],
  ['manhole', 17, 0.042, 49.8, 0, [0.8]],
  ['motorcycle', -7.7, -0.11, 17.0, 0, [0, 1.15], [0.7, 2.1, 1.15]],
  ['planter', -7.5, -0.11, 22.5, Q, [2.0], [0.8, 2.0, 0.9]],
  ['planter', 7.5, -0.11, 22.5, Q, [2.0], [0.8, 2.0, 0.9]],
  ['dumpster', 7.8, -0.11, 17.2, -Q, [1.9], [1.1, 1.9, 1.5]],
  ['trash-bag', 7.6, -0.11, 18.7, 0, [0, 0.55]],
  ['trash-bag', 8.05, -0.11, 18.95, 1, [0, 0.45]],
  ['power-box', 7.4, -0.11, 15.9, Math.PI, [0, 1.3], [0.45, 0.45, 1.3]],
];

export function createStreetProps(scene, world) {
  for (const [name, x, y, z, rotation, size, collider] of PROPS) {
    addProp(scene, name, [x, y, z], rotation, size);
    // O poste do semáforo não fica no centro do modelo.
    const post = name === 'traffic-light' ? [Math.sign(x) * 5.3, z < 43.5 ? 39.3 : 47.7] : [x, z];
    if (collider) world.addCollider(post[0], post[1], collider[0], collider[1], 'Mobiliário urbano', 0, collider[2], false);
  }
}
