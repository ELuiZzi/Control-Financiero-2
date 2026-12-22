import React, { useMemo, useState } from 'react';
import { Transaction } from '../types';
import { expenseAccount } from '../finance';
import { dayTitle, money, targetLabel, time } from '../format';
import { MovementRow, movementOrigin } from './MovementRow';
import { EmptyState, PageHeader } from './ui';
import { IconChevronLeft, IconChevronRight } from './Icons';

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const PAGE = 40;
const SWIPE_PX = 50;

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const searchable = (t: Transaction) =>
  plain([t.description, ...(t.tags || []), targetLabel(t.type === 'ingreso' ? t.target : expenseAccount(t.target)), movementOrigin(t), t.type, t.value.toFixed(2)].filter(Boolean).join(' '));

export const MovementsPage: React.FC<{ history: Transaction[]; onUndo: () => void }> = ({ history, onUndo }) => {
  const now = new Date();
  const [period, setPeriod] = useState(now.getFullYear() * 12 + now.getMonth()); // meses desde el año 0
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(PAGE);
  const [touchX, setTouchX] = useState<number | null>(null);

  const current = now.getFullYear() * 12 + now.getMonth();
  const month = period % 12;
  const year = Math.floor(period / 12);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const searching = words.length > 0;

  const go = (next: number) => { setPeriod(Math.min(next, current)); setVisible(PAGE); };

  const years = useMemo(() => {
    const set = new Set([new Date().getFullYear(), year, ...history.map(t => new Date(t.date).getFullYear())]);
    return [...set].sort((a, b) => b - a);
  }, [history, year]);

  const inMonth = useMemo(() => history.filter(t => {
    const d = new Date(t.date);
    return d.getMonth() === month && d.getFullYear() === year;
  }), [history, month, year]);

  const stats = useMemo(() => {
    let income = 0, expense = 0;
    const byTag = new Map<string, number>();
    inMonth.forEach(t => {
      if (t.type === 'ingreso') { income += t.value; return; }
      expense += t.value;
      const tags = t.tags?.length ? t.tags.map(tag => tag.trim().toLowerCase()) : ['sin etiqueta'];
      tags.forEach(tag => byTag.set(tag, (byTag.get(tag) || 0) + t.value));
    });
    return { income, expense, net: income - expense, tags: [...byTag.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6) };
  }, [inMonth]);

  // Buscando se revisa todo el historial; si no, solo el mes elegido
  const found = (searching ? history.filter(t => { const text = searchable(t); return words.every(w => text.includes(w)); }) : inMonth)
    .slice()
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const days: { title: string; items: Transaction[] }[] = [];
  found.slice(0, visible).forEach(t => {
    const title = dayTitle(new Date(t.date), now);
    const last = days[days.length - 1];
    if (last?.title === title) last.items.push(t);
    else days.push({ title, items: [t] });
  });

  return (
    <>
      <PageHeader title="Movimientos">
        {history.length > 0 && (
          <button type="button" onClick={onUndo} className="min-h-[44px] px-2 -mr-2 text-sm font-semibold text-red-700">Deshacer último</button>
        )}
      </PageHeader>

      <label htmlFor="mov-search" className="sr-only">Buscar movimientos</label>
      <input id="mov-search" type="search" value={query} onChange={e => { setQuery(e.target.value); setVisible(PAGE); }} placeholder="Buscar en todo el historial" className="field mb-4" />

      {!searching && (
        <section className="card p-4 mb-6">
          <div
            className="flex items-center justify-between -mx-2 -mt-2"
            onTouchStart={e => setTouchX(e.touches[0].clientX)}
            onTouchEnd={e => {
              const moved = touchX === null ? 0 : e.changedTouches[0].clientX - touchX;
              setTouchX(null);
              if (Math.abs(moved) > SWIPE_PX) go(period + (moved < 0 ? 1 : -1));
            }}
          >
            <button type="button" onClick={() => go(period - 1)} aria-label="Mes anterior" className="w-12 h-12 grid place-items-center rounded-full text-gray-700 hover:bg-gray-100">
              <IconChevronLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center font-semibold text-base">
              <select aria-label="Mes" value={month} onChange={e => go(year * 12 + Number(e.target.value))} className="min-h-[44px] px-1 bg-transparent appearance-none text-right cursor-pointer rounded">
                {MONTHS.map((m, i) => <option key={m} value={i} disabled={year * 12 + i > current}>{m}</option>)}
              </select>
              <select aria-label="Año" value={year} onChange={e => go(Number(e.target.value) * 12 + month)} className="min-h-[44px] px-1 bg-transparent appearance-none cursor-pointer rounded">
                {years.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <button type="button" onClick={() => go(period + 1)} disabled={period >= current} aria-label="Mes siguiente" className="w-12 h-12 grid place-items-center rounded-full text-gray-700 hover:bg-gray-100 disabled:opacity-25">
              <IconChevronRight className="w-5 h-5" />
            </button>
          </div>

          <dl className="num mt-1 space-y-1.5 text-[15px]">
            <div className="flex justify-between"><dt className="text-gray-600">Ingresos</dt><dd className="font-semibold text-emerald-700">+{money(stats.income)}</dd></div>
            <div className="flex justify-between"><dt className="text-gray-600">Gastos</dt><dd className="font-semibold">−{money(stats.expense)}</dd></div>
            <div className="flex justify-between items-baseline pt-2 border-t border-gray-200">
              <dt className="font-semibold">Neto del mes</dt>
              <dd className={`text-xl font-bold ${stats.net < 0 ? 'text-red-700' : ''}`}>{money(stats.net)}</dd>
            </div>
          </dl>

          {stats.tags.length > 0 && (
            <details className="group mt-3 border-t border-gray-200">
              <summary className="list-none cursor-pointer min-h-[44px] flex items-center justify-between text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
                ¿En qué se fue? <IconChevronRight className="w-4 h-4 text-gray-500 transition-transform group-open:rotate-90" />
              </summary>
              <ul className="space-y-3 pt-1">
                {stats.tags.map(([tag, amount]) => (
                  <li key={tag}>
                    <div className="flex justify-between gap-3 text-sm mb-1">
                      <span className="min-w-0 break-words">{tag.replace(/_/g, ' ')}</span>
                      <span className="num font-semibold">{money(amount)}</span>
                    </div>
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden" aria-hidden="true">
                      <div className={`h-full rounded-full ${tag === 'sin etiqueta' ? 'bg-gray-400' : 'bg-gray-800'}`} style={{ width: `${Math.round((amount / stats.expense) * 100)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {found.length === 0 ? (
        <EmptyState title={searching ? 'Sin resultados' : 'Sin movimientos este mes'}>
          {searching && 'Prueba con otra palabra, una etiqueta o un monto.'}
        </EmptyState>
      ) : (
        <div className="space-y-5">
          {searching && <p className="text-sm text-gray-600">{found.length} {found.length === 1 ? 'resultado' : 'resultados'}</p>}
          {days.map(({ title, items }) => (
            <section key={title}>
              <h2 className="text-sm font-semibold text-gray-600 mb-2">{title}</h2>
              <ul className="card divide-y divide-gray-100">
                {items.map(t => <MovementRow key={t.id} tx={t} detail={time(new Date(t.date))} />)}
              </ul>
            </section>
          ))}
          {visible < found.length && (
            <button type="button" onClick={() => setVisible(v => v + PAGE)} className="btn-secondary w-full">Ver más ({found.length - visible} restantes)</button>
          )}
        </div>
      )}
    </>
  );
};
