// The green card at the top of Statistics: what came in, what went out and what is
// left, in USD and in LBP as entered, each compared with the period before.
import { showFigure } from '../../components/counting.js';
import { $, CURRENCIES, fmtByCurrency } from '../../utils/format.js';
import { icon } from '../../icons/icons.js';
import { changeHtml } from './insights.js';

const FLOWS = [
  { kind: 'in', name: 'Income + Salary', of: (s, c) => s['income' + c] + s['salary' + c], higherIsGood: true },
  { kind: 'out', name: 'Expenses', of: (s, c) => s['expense' + c], higherIsGood: false },
];

/* Drawn once; after that only the figures change, so they count and the bars slide. */
function moneyParts(currency) {
  const box = $('stats-sum-' + currency.toLowerCase());
  if (!box.firstElementChild) box.innerHTML = `
    <h3 class="stats-chip" translate="no">${currency}</h3>
    <div class="hlbl">Net (incl. transfers)</div>
    <div class="hval"></div>
    <dl>${FLOWS.map(({ kind, name }) => `
      <div data-flow="${kind}">
        <dt>${icon(kind)}<span>${name}</span></dt>
        <dd class="stats-flow"></dd>
        <dd aria-hidden="true" class="track"><div class="fill" data-kind="${kind}"></div></dd>
        <dd class="stats-change"></dd>
      </div>`).join('')}
    </dl>`;
  return box;
}

function showRate(percent) {
  const ring = $('stats-rate');
  ring.style.setProperty('--to', `${Math.min(100, Math.max(0, percent ?? 0)) * 3.6}deg`);
  ring.classList.toggle('is-short', percent !== null && percent < 0);
  const text = percent === null ? '—' : percent + '%';
  ring.classList.toggle('is-long', text.length > 4);
  ring.innerHTML = `<bdi dir="ltr">${text}</bdi>`;
}

export function renderSummary(period, s, before) {
  $('stats-label').textContent = period.label;
  $('stats-label').classList.toggle('is-long', period.label.length > 20);
  $('stats-count').textContent = `${s.count} ${s.count === 1 ? 'entry' : 'entries'}`;
  $('stats-before').textContent = 'Compared with ' + period.before.label;
  showRate(s.savingsRatePct);
  for (const c of CURRENCIES) {
    const box = moneyParts(c);
    const net = s['net' + c];
    box.classList.toggle('is-negative', net <= -0.005);
    showFigure(box.querySelector('.hval'), fmtByCurrency(net, c));
    const larger = Math.max(...FLOWS.map(({ of }) => of(s, c))) || 1;
    for (const { kind, of, higherIsGood } of FLOWS) {
      const flow = box.querySelector(`[data-flow="${kind}"]`);
      showFigure(flow.querySelector('.stats-flow'), fmtByCurrency(of(s, c), c));
      flow.querySelector('.fill').style.width = `${(of(s, c) / larger * 100).toFixed(1)}%`;
      flow.querySelector('.stats-change').innerHTML = changeHtml(of(s, c), of(before, c), c, higherIsGood);
    }
  }
}
