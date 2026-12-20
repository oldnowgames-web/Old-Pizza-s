/** Limites das áreas acessíveis, compartilhados pelo jogador e pelos objetos carregados. */
export const FACADE_Z = 13.5; // mesmo z de FACADE em facade.js

// Barreira invisível nas pontas da rua: o passeio das lojas termina em |x| ≈ 68
// e dali em diante o jogador não passa (há prédios só de cenário depois disso).
export const CITY_EDGE_MIN_X = -66.5;
export const CITY_EDGE_MAX_X = 66.5;

export function walkLimits(z, inset = 0) {
  const outside = z > 13.55;
  const city = z > 28.7;
  const halfX = city ? 76 : outside ? 6.25 + inset : 4.55 + inset;
  return {
    minX: city ? CITY_EDGE_MIN_X + inset : -halfX,
    maxX: city ? CITY_EDGE_MAX_X - inset : halfX,
    minZ: -3.55 - inset,
    // Fim do passeio do outro lado da rua.
    maxZ: city ? 53.2 : outside ? 52.6 : 14.55,
  };
}
