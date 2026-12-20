// Evento e meta de cada dia, e a tela de resumo do expediente.
const EVENTS = [
  { name: 'Dia tranquilo', tip: 1, goal: 4 },
  { name: 'Clientes generosos: gorjetas +50%', tip: 1.5, goal: 4 },
  { name: 'Dia de chuva: gorjetas -25%', tip: .75, goal: 3 },
  { name: 'Festival do bairro: gorjetas em dobro', tip: 2, goal: 6 },
];
export const dayPlan = (day) => {
  const event = EVENTS[(day - 1) % EVENTS.length];
  return { ...event, bonusCents: event.goal * 800 };
};

const money = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function showDaySummary(report, { salaryCents = 0, unpaid = false } = {}, onClose = () => {}) {
  const next = dayPlan(report.dayNumber + 1);
  const other = report.operatingExpensesCents - (unpaid ? 0 : salaryCents);
  const rows = [
    ['🍕 Pizzas vendidas', report.orders],
    ['💵 Vendas', money(report.salesCents)],
    ['🤝 Gorjetas', money(report.tipsCents)],
    ['🎯 Bônus da meta', report.goalMet ? money(report.bonusCents) : 'Meta não batida'],
    ['🧀 Ingredientes', `- ${money(report.ingredientCostsCents)}`],
    ['👨‍🍳 Salários', unpaid ? `${money(salaryCents)} em atraso` : `- ${money(salaryCents)}`],
    ['⚡ Energia e manutenção', `- ${money(other)}`],
    ['🗑️ Pizzas no lixo', `${report.wastedPizzas} (≈ ${money(report.wastedCents)} perdidos)`],
    ['🛒 Compras e melhorias', money(report.assetPurchasesCents)],
    ['⭐ Reputação', `${Math.round(report.reputation)}/100`],
    ['🏦 Saldo em caixa', money(report.balanceAfterCents)],
  ];
  const profit = report.netProfitCents;
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:#070b18dd;padding:16px;font-family:system-ui,sans-serif';
  box.innerHTML = `<div style="background:#fff6e6;color:#3a2418;border-radius:16px;padding:22px;width:min(420px,100%);max-height:100%;overflow:auto">
    <h2 style="margin:0 0 4px">🌙 Fim do dia ${report.dayNumber}</h2>
    <p style="margin:0 0 12px;font-size:22px;font-weight:700;color:${profit >= 0 ? '#247a3d' : '#b3261e'}">${profit >= 0 ? 'Lucro' : 'Prejuízo'}: ${money(Math.abs(profit))}</p>
    ${rows.map(([k, v]) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px solid #e8d8bc"><span>${k}</span><b style="text-align:right">${v}</b></div>`).join('')}
    <p>Amanhã: <b>${next.name}</b>. Meta: ${next.goal} pizzas (bônus ${money(next.bonusCents)}).</p>
    <button style="width:100%;padding:12px;border:0;border-radius:10px;background:#c4391d;color:#fff;font-weight:700;cursor:pointer">Começar próximo dia</button></div>`;
  box.querySelector('button').onclick = () => { box.remove(); onClose(); };
  document.body.append(box);
}
