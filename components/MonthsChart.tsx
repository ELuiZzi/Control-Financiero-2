import React from 'react';
import { money, MONTHS } from '../format';

export interface MonthTotals {
  period: number; // meses desde el año 0
  income: number;
  expense: number;
}

const SERIES = [
  { key: 'income', label: 'Ingresos', color: 'bg-emerald-600' },
  { key: 'expense', label: 'Gastos', color: 'bg-orange-600' },
] as const;

// Tope redondo del eje: 1, 2, 4, 5 o 10 por una potencia de diez
const niceMax = (value: number) => {
  const unit = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  return [1, 2, 4, 5, 10].map(n => n * unit).find(n => n >= value)!;
};

const tick = (value: number, max: number) =>
  max >= 1_000_000 ? `${value / 1_000_000} M` : max >= 10_000 ? `${value / 1000} mil` : value.toLocaleString('es-MX');

const shortMonth = (period: number) => MONTHS[period % 12].slice(0, 3);

// Ingresos y gastos de varios meses. Tocar un mes lo elige, y sus cifras exactas se leen arriba.
export const MonthsChart: React.FC<{ months: MonthTotals[]; selected: number; onSelect: (period: number) => void }> = ({ months, selected, onSelect }) => {
  const max = niceMax(Math.max(...months.flatMap(m => [m.income, m.expense])));
  const first = months[0].period;
  const last = months[months.length - 1].period;
  const year = (p: number) => Math.floor(p / 12);

  return (
    <section className="mt-3 pt-3 border-t border-gray-200" aria-label="Ingresos y gastos por mes">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-4">
        <h2 className="text-[15px] font-semibold">
          {shortMonth(first)}{year(first) !== year(last) && ` ${year(first)}`} a {shortMonth(last).toLowerCase()} {year(last)}
        </h2>
        <p className="flex gap-3 text-[13px] text-gray-600">
          {SERIES.map(s => (
            <span key={s.key} className="flex items-center gap-1.5"><span className={`w-2.5 h-2.5 rounded-sm ${s.color}`} aria-hidden="true" />{s.label}</span>
          ))}
        </p>
      </div>
      <div className="flex">
        <div className="num relative h-28 w-11 shrink-0 text-xs text-gray-600" aria-hidden="true">
          {[1, 0.5, 0].map(f => (
            <span key={f} className="absolute right-2 translate-y-1/2 whitespace-nowrap" style={{ bottom: `${f * 100}%` }}>{f === 0 ? 0 : tick(max * f, max)}</span>
          ))}
        </div>
        <div className="relative flex-1 min-w-0">
          <div className="absolute inset-x-0 top-0 h-28" aria-hidden="true">
            {[1, 0.5, 0].map(f => <div key={f} className="absolute inset-x-0 border-t border-gray-200" style={{ bottom: `${f * 100}%` }} />)}
          </div>
          <div className="relative flex">
            {months.map(m => (
              <button
                key={m.period}
                type="button"
                aria-pressed={m.period === selected}
                aria-label={`${MONTHS[m.period % 12]} ${year(m.period)}: ingresos ${money(m.income)}, gastos ${money(m.expense)}`}
                title={`Ingresos ${money(m.income)}\nGastos ${money(m.expense)}`}
                onClick={() => onSelect(m.period)}
                className="group flex-1 min-w-0"
              >
                <span className="flex items-end justify-center gap-0.5 h-28 px-0.5 group-hover:opacity-80">
                  {SERIES.map(s => (
                    <span
                      key={s.key}
                      className={`flex-1 max-w-[14px] rounded-t ${s.color}`}
                      style={{ height: `${(m[s.key] / max) * 100}%`, minHeight: m[s.key] > 0 ? 2 : 0 }}
                    />
                  ))}
                </span>
                <span className="flex h-9 items-center justify-center">
                  <span className={`px-2 max-[359px]:px-1.5 py-0.5 rounded-full text-[13px] ${m.period === selected ? 'bg-ink text-on-ink font-semibold' : 'text-gray-600'}`}>{shortMonth(m.period)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
