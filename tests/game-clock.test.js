import test from 'node:test';
import assert from 'node:assert/strict';
import { GameClock } from '../js/gameClock.js';

function installStorage() {
  const values = new Map();
  globalThis.localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
  return values;
}

test('relógio começa às 08:00 no primeiro dia', () => {
  installStorage();
  const clock = new GameClock(1);
  const snapshot = clock.getSnapshot();
  assert.equal(snapshot.dayNumber, 1);
  assert.equal(snapshot.timeText, '08:00');
  assert.equal(snapshot.weekday, 'SEGUNDA-FEIRA');
});

test('relógio avança um minuto por segundo apenas durante a partida', () => {
  installStorage();
  const clock = new GameClock(1);
  assert.equal(clock.update(1, 1, false).timeText, '08:00');
  assert.equal(clock.update(.5, 1, true).timeText, '08:00');
  assert.equal(clock.update(.5, 1, true).timeText, '08:01');
  assert.equal(clock.update(2, 1, true).timeText, '08:03');
});

test('horário persiste e não avança enquanto o jogo está pausado', () => {
  installStorage();
  const first = new GameClock(2);
  for (let minute = 0; minute < 35; minute++) first.update(1, 2, true);
  assert.equal(first.getSnapshot().timeText, '08:35');
  const second = new GameClock(2);
  assert.equal(second.getSnapshot().timeText, '08:35');
  second.update(30, 2, false);
  assert.equal(second.getSnapshot().timeText, '08:35');
});

test('novo expediente sincroniza o dia e reinicia às 08:00', () => {
  installStorage();
  const clock = new GameClock(3);
  clock.update(90, 3, true);
  assert.equal(clock.syncDay(4), true);
  assert.equal(clock.getSnapshot().dayNumber, 4);
  assert.equal(clock.getSnapshot().timeText, '08:00');
  assert.equal(clock.getSnapshot().weekday, 'QUINTA-FEIRA');
});

test('relógio não ultrapassa o fim do expediente', () => {
  installStorage();
  const clock = new GameClock(1);
  clock.minuteOfDay = 23 * 60 + 58;
  clock.update(4, 1, true);
  const snapshot = clock.getSnapshot();
  assert.equal(snapshot.timeText, '23:59');
  assert.equal(snapshot.isClosingTime, true);
});

test('dados corrompidos do relógio retornam a um horário seguro', () => {
  const storage = installStorage();
  storage.set('pizzaMaster3D.gameClock.v1', '{inválido');
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(new GameClock(1).getSnapshot().timeText, '08:00');
  } finally {
    console.warn = originalWarn;
  }
});
