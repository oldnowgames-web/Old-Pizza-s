// Bancada da equipe: um trecho junto à parede do fundo para cada pizzaiolo que trabalha sozinho.
export const SECTION_X = [-2.45, -1.55, -.65];
export const SECTION = { z: -3.52, width: .9, depth: .66 };
const AISLE_Z = -2.72; // onde o pizzaiolo fica de pé

// Caminho de cada pizzaiolo: trecho → corredor → forno → balcão. Ele só anda sobre essa linha.
export function cookPath(index) {
  return [
    [SECTION_X[index], AISLE_Z], [.75, AISLE_Z], [.75, -1.65],
    // Cada um tem o próprio lugar no forno e no balcão, para não ficarem um dentro do outro.
    [2.2 + index * .45, -1.65], [2.2 + index * .45, 3], [.4 - index * .4, 3],
  ];
}
export const STOPS = { bench: 0, oven: 3, counter: 5 };

export function distanceTo(path, stop) {
  let total = 0;
  for (let i = 1; i <= stop; i++) total += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return total;
}

export function pointAt(path, distance) {
  let rest = distance;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1];
    const [bx, bz] = path[i];
    const length = Math.hypot(bx - ax, bz - az);
    if (rest <= length || i === path.length - 1) {
      const t = length ? Math.max(0, Math.min(1, rest / length)) : 0;
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: bx - ax, dz: bz - az };
    }
    rest -= length;
  }
  return { x: path[0][0], z: path[0][1], dx: 0, dz: 1 };
}
