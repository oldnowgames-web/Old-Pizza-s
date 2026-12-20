const STORAGE_KEY = 'pizzaMaster3D.reputation.v1';
const STORAGE_VERSION = 1;
const MAX_REVIEWS = 300;
const MAX_HISTORY = 80;

function defaults() {
  return {
    version: STORAGE_VERSION,
    score: 62,
    reviews: 0,
    starsTotal: 0,
    recentReviews: [],
    history: [{ score: 62, label: 'Início', timestamp: Date.now() }],
  };
}

function clamp(value, min, max) {
  const n = Number(value);
  return Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));
}

export class ReputationSystem {
  constructor() {
    this.state = this.load();
  }

  load() {
    try {
      const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
      if (!saved) return defaults();
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return defaults();
      const initial = defaults();
      return {
        version: STORAGE_VERSION,
        score: clamp(parsed.score ?? initial.score, 0, 100),
        reviews: Math.max(0, Math.round(Number(parsed.reviews) || 0)),
        starsTotal: Math.max(0, Number(parsed.starsTotal) || 0),
        recentReviews: Array.isArray(parsed.recentReviews) ? parsed.recentReviews.filter((item) => item && typeof item === 'object').slice(-MAX_REVIEWS) : [],
        history: Array.isArray(parsed.history) && parsed.history.length
          ? parsed.history.filter((item) => item && typeof item === 'object').slice(-MAX_HISTORY)
          : initial.history,
      };
    } catch (error) {
      console.warn('Reputação: salvamento inválido; usando reputação inicial.', error);
      return defaults();
    }
  }

  save() {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(this.state));
      return true;
    } catch (error) {
      console.warn('Reputação: não foi possível salvar os dados.', error);
      return false;
    }
  }

  recordReview(order, result) {
    if (!order?.id || !result) return null;
    if (this.state.recentReviews.some((review) => review.orderId === order.id)) return this.getSnapshot();

    const reviewScore = clamp((Number(result.total) || 0) * 100, 0, 100);
    const previousScore = this.state.score;
    // Média móvel com peso baixo para que um único pedido não altere a nota
    // geral de forma brusca.
    const nextScore = clamp(previousScore * .94 + reviewScore * .06, 0, 100);
    this.state.score = Math.round(nextScore * 10) / 10;
    this.state.reviews += 1;
    this.state.starsTotal += clamp(result.stars, 1, 5);
    const review = {
      orderId: order.id,
      orderNumber: order.number || order.id,
      stars: clamp(result.stars, 1, 5),
      score: reviewScore,
      reputationAfter: this.state.score,
      timestamp: Date.now(),
    };
    this.state.recentReviews.push(review);
    if (this.state.recentReviews.length > MAX_REVIEWS) this.state.recentReviews.shift();
    this.state.history.push({
      score: this.state.score,
      label: `Pedido #${order.number || order.id}`,
      timestamp: review.timestamp,
    });
    if (this.state.history.length > MAX_HISTORY) this.state.history.shift();
    this.save();
    return this.getSnapshot();
  }

  getDemandMultiplier() {
    return clamp(.78 + this.state.score / 250, .78, 1.18);
  }

  getPatienceMultiplier() {
    return clamp(.96 + this.state.score / 2500, .96, 1.0);
  }

  getSnapshot() {
    const stars = Math.max(1, Math.min(5, Math.round(this.state.score / 20)));
    return {
      score: this.state.score,
      stars,
      starsText: `${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}`,
      reviews: this.state.reviews,
      averageStars: this.state.reviews ? this.state.starsTotal / this.state.reviews : 0,
      recentReviews: [...this.state.recentReviews].slice(-20).reverse(),
      history: [...this.state.history].slice(-24),
      demandMultiplier: this.getDemandMultiplier(),
    };
  }
}
