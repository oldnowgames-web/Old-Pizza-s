const STORAGE_KEY = 'pizzaMaster3D.gameClock.v1';
const STORAGE_VERSION = 1;
const START_MINUTE = 8 * 60;
const LAST_MINUTE = 23 * 60 + 59;
const GAME_MINUTES_PER_REAL_SECOND = 1;

const WEEKDAYS = [
  'SEGUNDA-FEIRA',
  'TERÇA-FEIRA',
  'QUARTA-FEIRA',
  'QUINTA-FEIRA',
  'SEXTA-FEIRA',
  'SÁBADO',
  'DOMINGO',
];

function safeDay(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(1, Math.floor(number)) : 1;
}

function safeMinute(value) {
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.min(LAST_MINUTE, Math.max(START_MINUTE, Math.floor(number)))
    : START_MINUTE;
}

// Almoço e jantar (em minutos do dia do jogo).
const RUSH_HOURS = [[12 * 60, 14 * 60], [19 * 60, 21 * 60]];

export class GameClock {
  constructor(dayNumber = 1) {
    this.dayNumber = safeDay(dayNumber);
    this.minuteOfDay = START_MINUTE;
    this.minuteAccumulator = 0;
    this.load();
    this.syncDay(dayNumber);
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== STORAGE_VERSION) return;
      this.dayNumber = safeDay(parsed.dayNumber);
      this.minuteOfDay = safeMinute(parsed.minuteOfDay);
    } catch (error) {
      console.warn('Não foi possível carregar o relógio do jogo. O horário foi reiniciado.', error);
      this.dayNumber = 1;
      this.minuteOfDay = START_MINUTE;
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: STORAGE_VERSION,
        dayNumber: this.dayNumber,
        minuteOfDay: this.minuteOfDay,
      }));
    } catch (error) {
      console.warn('Não foi possível salvar o relógio do jogo.', error);
    }
  }

  syncDay(dayNumber) {
    const nextDay = safeDay(dayNumber);
    if (nextDay === this.dayNumber) return false;
    this.dayNumber = nextDay;
    this.minuteOfDay = START_MINUTE;
    this.minuteAccumulator = 0;
    this.save();
    return true;
  }

  update(realDeltaSeconds, economyDayNumber = this.dayNumber, active = true) {
    this.syncDay(economyDayNumber);

    if (active && this.minuteOfDay < LAST_MINUTE) {
      const delta = Math.max(0, Number(realDeltaSeconds) || 0);
      this.minuteAccumulator += delta * GAME_MINUTES_PER_REAL_SECOND;
      const elapsedMinutes = Math.floor(this.minuteAccumulator);
      if (elapsedMinutes > 0) {
        this.minuteOfDay = Math.min(LAST_MINUTE, this.minuteOfDay + elapsedMinutes);
        this.minuteAccumulator -= elapsedMinutes;
        if (this.minuteOfDay >= LAST_MINUTE) this.minuteAccumulator = 0;
        this.save();
      }
    }

    return this.getSnapshot();
  }

  getSnapshot() {
    const hour = Math.floor(this.minuteOfDay / 60);
    const minute = this.minuteOfDay % 60;
    const weekday = WEEKDAYS[(this.dayNumber - 1) % WEEKDAYS.length];
    const isRush = RUSH_HOURS.some(([from, to]) => this.minuteOfDay >= from && this.minuteOfDay < to);
    const period = isRush ? 'HORÁRIO DE PICO' : hour < 12 ? 'MANHÃ' : hour < 18 ? 'TARDE' : hour < 22 ? 'NOITE' : 'FIM DO EXPEDIENTE';
    return {
      dayNumber: this.dayNumber,
      weekday,
      minuteOfDay: this.minuteOfDay,
      hour,
      minute,
      timeText: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      period,
      isRush,
      isClosingTime: this.minuteOfDay >= LAST_MINUTE,
      gameMinutesPerRealSecond: GAME_MINUTES_PER_REAL_SECOND,
    };
  }
}

export const GAME_CLOCK_CONFIG = Object.freeze({
  startTime: '08:00',
  endTime: '23:59',
  gameMinutesPerRealSecond: GAME_MINUTES_PER_REAL_SECOND,
});
