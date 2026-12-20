// Cinco estados visuais do céu. Os horários usam minutos do relógio do jogo.
// Cada transição dura 30 minutos de jogo; o próximo panorama é pré-carregado
// somente 3 minutos antes para evitar manter vários mapas na memória da GPU.
export const SKY_TRANSITION_MINUTES = 30;
export const SKY_PRELOAD_MINUTES = 3;

const blend = (from, to, minute, start, end) => ({
  from,
  to,
  start,
  end,
  blend: Math.max(0, Math.min(1, (minute - start) / (end - start))),
  preload: minute >= start - SKY_PRELOAD_MINUTES,
});

/** Retorna o par de panoramas e o peso de transição para um minuto do jogo. */
export function getSkyBlend(minuteOfDay) {
  const numericMinute = Number(minuteOfDay);
  const minute = minuteOfDay == null || !Number.isFinite(numericMinute)
    ? 480
    : Math.max(0, Math.min(1439, Math.floor(numericMinute)));

  if (minute < 540) return blend('dawn', 'day', minute, 510, 540);
  if (minute < 1000) return blend('day', 'sunsetWarm', minute, 970, 1000);
  if (minute < 1080) return blend('sunsetWarm', 'sunsetPink', minute, 1050, 1080);
  if (minute < 1150) return blend('sunsetPink', 'night', minute, 1120, 1150);

  return {
    from: 'night',
    to: 'night',
    start: 1150,
    end: 1440,
    blend: 0,
    preload: false,
  };
}
