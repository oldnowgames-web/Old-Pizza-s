import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdaptiveResolution, ADAPTIVE } from '../js/adaptiveQuality.js';

// Simula o PC: o tempo do quadro depende (ou não) da resolução e das sombras.
function sim({ max = 1.6, gpuBound = true, baseMs = 40, shadowSaves = 0 } = {}) {
  const state = { max, applied: [], half: [], ratio: max, halfOn: false };
  const a = createAdaptiveResolution({
    maxRatio: () => state.max,
    apply: (r) => { state.ratio = r; state.applied.push(r); },
    setHalfShadows: (on) => { state.half.push(on); state.halfOn = on; },
  });
  const frameMs = () => {
    const base = baseMs - (state.halfOn ? shadowSaves : 0);
    return gpuBound ? base * (state.ratio * state.ratio) / (max * max) : base;
  };
  const run = (seconds) => { for (let t = 0; t < seconds; t += frameMs() / 1000) a.tick(frameMs() / 1000); };
  return { a, state, run };
}

test('PC rápido: nada muda', () => {
  const { a, state, run } = sim({ baseMs: 16.6 });
  run(60);
  assert.equal(state.applied.length, 0);
  assert.equal(state.half.length, 0);
  assert.equal(a.ratio, 1.6);
});

test('gargalo na placa de vídeo: as sombras relaxam primeiro e depois a resolução cai', () => {
  const { a, state, run } = sim({ gpuBound: true, baseMs: 40 });
  run(60);
  assert.deepEqual(state.half.slice(0, 1), [true]);
  assert.ok(a.ratio < 1.6);
  assert.ok(a.ratio >= ADAPTIVE.minRatio);
});

test('gargalo no processador: a resolução NÃO fica reduzida (sem embaçar à toa)', () => {
  const { a, run } = sim({ gpuBound: false, baseMs: 40 });
  run(90);
  assert.equal(a.ratio, 1.6);
});

test('depois de não ajudar, novas reduções ficam bloqueadas por um tempo', () => {
  const { state, run } = sim({ gpuBound: false, baseMs: 40 });
  run(40);
  const trials = state.applied.length;
  run(30); // ainda dentro do bloqueio de 60 s
  assert.ok(state.applied.length <= trials + 0);
});

test('não age durante o aquecimento inicial', () => {
  const { state, run } = sim({ baseMs: 40 });
  run(ADAPTIVE.warmup - 0.5);
  assert.equal(state.applied.length, 0);
  assert.equal(state.half.length, 0);
});

test('travadas isoladas e pausa não contam', () => {
  const { a, state } = sim({ baseMs: 16 });
  for (let i = 0; i < 200; i++) { a.tick(0.016); a.tick(1.5); }
  assert.equal(state.applied.length, 0);
});

test('mudar a qualidade nas opções redefine tudo', () => {
  const { a, state, run } = sim({ gpuBound: true, baseMs: 40 });
  run(40);
  state.max = 1;
  a.tick(0.016);
  assert.equal(a.ratio, 1);
  assert.equal(a.halfShadows, false);
});

test('com folga, a resolução volta a subir', () => {
  const { a, state, run } = sim({ gpuBound: true, baseMs: 40 });
  run(40);
  const low = a.ratio;
  assert.ok(low < 1.6);
  state.baseOverride = true;
  // o PC passa a ter folga: quadros de 10 ms
  for (let t = 0; t < 120; t += 0.01) a.tick(0.01);
  assert.ok(a.ratio > low);
});


test('sombras completas só são restauradas depois de folga sustentada e permanecem se o PC aguentar', () => {
  const state = { max: 1.6, baseMs: 40, shadowSaving: 26, applied: [], half: [], ratio: 1.6, halfOn: false };
  const a = createAdaptiveResolution({
    maxRatio: () => state.max,
    apply: (ratio) => { state.ratio = ratio; state.applied.push(ratio); },
    setHalfShadows: (on) => { state.halfOn = on; state.half.push(on); },
  });
  const tickFor = (seconds) => {
    let elapsed = 0;
    while (elapsed < seconds) {
      const ms = Math.max(8, state.baseMs - (state.halfOn ? state.shadowSaving : 0));
      const delta = ms / 1000;
      a.tick(delta);
      elapsed += delta;
    }
  };

  tickFor(16);
  assert.equal(a.halfShadows, true, 'sombras em meia frequência aliviam a carga inicial');

  // A carga geral do jogo diminui; o controlador deve tentar restaurar as sombras.
  state.baseMs = 20;
  tickFor(18);
  assert.equal(a.halfShadows, false, 'sombras completas voltam após folga sustentada');
  assert.equal(state.half.at(-1), false);
});

test('se restaurar sombras completas voltar a causar lentidão, o modo econômico é reativado', () => {
  const state = { max: 1.6, baseMs: 40, shadowSaving: 26, applied: [], half: [], ratio: 1.6, halfOn: false };
  const a = createAdaptiveResolution({
    maxRatio: () => state.max,
    apply: (ratio) => { state.ratio = ratio; state.applied.push(ratio); },
    setHalfShadows: (on) => { state.halfOn = on; state.half.push(on); },
  });
  const tickFor = (seconds) => {
    let elapsed = 0;
    while (elapsed < seconds) {
      const ms = Math.max(8, state.baseMs - (state.halfOn ? state.shadowSaving : 0));
      const delta = ms / 1000;
      a.tick(delta);
      elapsed += delta;
    }
  };

  tickFor(45);
  assert.equal(a.halfShadows, true);
  assert.ok(state.half.includes(false), 'o controlador tentou restaurar sombras completas');
  assert.equal(state.half.at(-1), true, 'o controlador reativou o modo econômico após medir a queda');
});

test('qualidade baixa sem sombras não ativa o limitador de frequência de sombras', () => {
  const state = { max: 1, applied: [], half: [], ratio: 1, halfOn: false };
  const a = createAdaptiveResolution({
    maxRatio: () => state.max,
    apply: (ratio) => { state.ratio = ratio; state.applied.push(ratio); },
    canHalfShadows: () => false,
    setHalfShadows: (on) => { state.halfOn = on; state.half.push(on); },
  });
  for (let i = 0; i < 900; i++) a.tick(0.04);
  assert.equal(a.halfShadows, false);
  assert.deepEqual(state.half, []);
});


test('sync aplica imediatamente a qualidade escolhida e restaura sombras automáticas', () => {
  const state = { max: 1.6, applied: [], half: [], ratio: 1.6, halfOn: false };
  const a = createAdaptiveResolution({
    maxRatio: () => state.max,
    apply: (ratio) => { state.ratio = ratio; state.applied.push(ratio); },
    setHalfShadows: (on) => { state.halfOn = on; state.half.push(on); },
  });
  let activeSeconds = 0;
  while (activeSeconds < 12) {
    const delta = (state.halfOn ? 14 : 40) / 1000;
    a.tick(delta);
    activeSeconds += delta;
  }
  assert.equal(a.halfShadows, true);

  state.max = 1.25;
  a.sync();
  assert.equal(a.ratio, 1.25);
  assert.equal(a.halfShadows, false);
  assert.equal(state.half.at(-1), false);
  assert.equal(state.applied.at(-1), 1.25);
});
