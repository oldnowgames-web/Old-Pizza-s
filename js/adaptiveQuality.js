// Qualidade adaptativa com histerese e testes controlados.
// A ordem é: testar sombras em meia frequência, testar a resolução apenas se
// necessário e restaurar qualidade gradualmente quando houver folga sustentada.
export const ADAPTIVE = Object.freeze({
  slowMs: 22,                 // acima de ~45 FPS, considera carga persistente
  fastMs: 17.6,               // abaixo de ~57 FPS, considera que há folga
  slowSeconds: 1.5,
  fastSeconds: 7,
  warmup: 4,                  // ignora compilação inicial de shaders
  settle: 2,                 // intervalo mínimo entre decisões
  trialWarmup: 0.7,           // descarta a transição imediatamente após uma mudança
  trialSeconds: 2.2,          // janela de medição de cada tentativa
  minGain: 0.08,              // mudança só permanece se melhorar ao menos 8%
  step: 0.1,
  recoveryStep: 0.05,         // recuperação mais lenta para evitar oscilações
  minRatio: 0.85,
  lockSeconds: 60,            // bloqueia nova tentativa de resolução sem benefício
  shadowLockSeconds: 90,      // não repete logo um teste de sombras sem benefício
  maxIgnoredDelta: 0.25,      // troca de aba/travada isolada não vira amostra
});

const safeMaxRatio = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0.5, number) : 1;
};

/**
 * @param {{
 *   maxRatio: () => number,
 *   apply: (ratio: number) => void,
 *   setHalfShadows?: (on: boolean) => void,
 *   canHalfShadows?: () => boolean,
 * }} io
 */
export function createAdaptiveResolution(io) {
  let ratio = safeMaxRatio(io.maxRatio());
  let lastMax = ratio;
  let elapsed = 0;
  let sinceChange = 0;
  let slow = 0;
  let fast = 0;
  let avgMs = 1000 / 60;
  let halfShadows = false;
  let trial = null;
  let resolutionLockUntil = 0;
  let shadowLockUntil = 0;

  const resetCounters = () => {
    sinceChange = 0;
    slow = 0;
    fast = 0;
  };

  const applyRatio = (next) => {
    const bounded = Math.max(ADAPTIVE.minRatio, Math.min(lastMax, Number(next.toFixed(2))));
    if (Math.abs(bounded - ratio) < 0.001) return;
    ratio = bounded;
    io.apply(ratio);
  };

  const setShadows = (on) => {
    const next = Boolean(on && io.setHalfShadows && (io.canHalfShadows?.() ?? true));
    if (next === halfShadows) return;
    halfShadows = next;
    io.setHalfShadows?.(next);
  };

  const beginTrial = (type, before, previousRatio = ratio) => {
    trial = {
      type,
      before: Math.max(1, before),
      previousRatio,
      warmup: 0,
      sampleSeconds: 0,
      sampleFrames: 0,
      sampleMs: 0,
    };
    resetCounters();
  };

  const finishTrial = () => {
    const observedMs = trial.sampleMs / Math.max(1, trial.sampleFrames);
    const gain = (trial.before - observedMs) / trial.before;
    const completed = trial;
    trial = null;

    if (completed.type === 'shadows') {
      if (gain < ADAPTIVE.minGain) {
        setShadows(false);
        shadowLockUntil = elapsed + ADAPTIVE.shadowLockSeconds;
      }
      // Se ajudou, mantém meia frequência até existir folga real para restaurar.
    } else if (completed.type === 'resolution' && gain < ADAPTIVE.minGain) {
      applyRatio(completed.previousRatio);
      resolutionLockUntil = elapsed + ADAPTIVE.lockSeconds;
    } else if (completed.type === 'shadow-restore' && observedMs > ADAPTIVE.slowMs) {
      // A sombra completa voltou, mas o custo foi alto: retorna ao modo econômico
      // e evita repetir o teste a cada poucos segundos.
      setShadows(true);
      shadowLockUntil = elapsed + ADAPTIVE.shadowLockSeconds;
    }
    resetCounters();
  };

  const syncToSelectedQuality = () => {
    lastMax = safeMaxRatio(io.maxRatio());
    trial = null;
    resolutionLockUntil = 0;
    shadowLockUntil = 0;
    setShadows(false);
    applyRatio(lastMax);
    elapsed = 0;
    avgMs = 1000 / 60;
    resetCounters();
  };

  return {
    get ratio() { return ratio; },
    get halfShadows() { return halfShadows; },
    get isTrial() { return Boolean(trial); },
    /** Sincroniza imediatamente mudanças manuais de qualidade feitas no menu. */
    sync: syncToSelectedQuality,
    /** Chame uma vez por quadro enquanto a partida estiver ativa. */
    tick(delta) {
      if (!(delta > 0) || delta > ADAPTIVE.maxIgnoredDelta) return;

      const max = safeMaxRatio(io.maxRatio());
      if (Math.abs(max - lastMax) > 0.001) {
        syncToSelectedQuality();
        return;
      }

      elapsed += delta;
      sinceChange += delta;
      avgMs += (delta * 1000 - avgMs) * Math.min(1, delta * 4);
      if (elapsed < ADAPTIVE.warmup) return;

      // Cada mudança é medida isoladamente. A primeira parte da janela é descartada
      // para não misturar o quadro anterior à mudança com o novo estado do renderizador.
      if (trial) {
        trial.warmup += delta;
        if (trial.warmup > ADAPTIVE.trialWarmup) {
          trial.sampleMs += delta * 1000;
          trial.sampleFrames += 1;
          trial.sampleSeconds += delta;
        }
        if (trial.sampleSeconds >= ADAPTIVE.trialSeconds) finishTrial();
        return;
      }

      if (sinceChange < ADAPTIVE.settle) return;

      if (avgMs > ADAPTIVE.slowMs) {
        slow += delta;
        fast = 0;
      } else if (avgMs < ADAPTIVE.fastMs) {
        fast += delta;
        slow = 0;
      } else {
        slow = 0;
        fast = 0;
      }

      if (slow >= ADAPTIVE.slowSeconds) {
        const canThrottleShadows = Boolean(io.setHalfShadows) && (io.canHalfShadows?.() ?? true);
        if (!halfShadows && canThrottleShadows && elapsed >= shadowLockUntil) {
          setShadows(true);
          beginTrial('shadows', avgMs);
          return;
        }

        if (ratio > ADAPTIVE.minRatio && elapsed >= resolutionLockUntil) {
          const previous = ratio;
          const next = Math.max(ADAPTIVE.minRatio, +(ratio - ADAPTIVE.step).toFixed(2));
          beginTrial('resolution', avgMs, previous);
          applyRatio(next);
          return;
        }
        slow = 0;
      } else if (fast >= ADAPTIVE.fastSeconds) {
        if (ratio < max - 0.001) {
          applyRatio(Math.min(max, +(ratio + ADAPTIVE.recoveryStep).toFixed(2)));
          resetCounters();
          return;
        }

        // Sombras completas só voltam quando a resolução já foi recuperada e o
        // desempenho permaneceu folgado durante vários segundos.
        if (halfShadows && elapsed >= shadowLockUntil) {
          setShadows(false);
          beginTrial('shadow-restore', avgMs);
          return;
        }
      }
    },
  };
}
