import React from 'react';
import { AppState, Transaction } from '../types';
import { getPendingCharges, PendingCharge, roundMoney } from '../finance';
import { SyncStatus } from '../repo';
import { ACCOUNTS, ACCOUNT_ORDER, dayTitle, daysBetween, money, newestFirst, shortDate } from '../format';
import { MovementRow } from './MovementRow';
import { EmptyState } from './ui';
import { IconCheck, IconChevronDown } from './Icons';

interface HomePageProps {
  state: AppState;
  sync: SyncStatus | null;
  onPay: (charge: PendingCharge) => void;
  onShowMovements: () => void;
  onSelect: (tx: Transaction) => void;
}

const recentDay = (d: Date) => (daysBetween(d, new Date()) <= 1 ? dayTitle(d) : shortDate(d));

export const HomePage: React.FC<HomePageProps> = ({ state, sync, onPay, onShowMovements, onSelect }) => {
  const pending = getPendingCharges(state.fixedExpenses);
  const total = roundMoney(state.ahorro + state.personales + state.negocio);
  const pendingTotal = roundMoney(pending.reduce((acc, c) => acc + c.expense.value, 0));
  // Una cuenta en negativo no ocupa lugar en la barra
  const positive = ACCOUNT_ORDER.reduce((acc, a) => acc + Math.max(0, state[a]), 0);

  return (
    <>
      <header className="mb-5">
        <div className="flex items-center justify-between gap-3 min-h-[28px]">
          <h1 className="text-[15px] font-medium text-gray-600">Patrimonio total</h1>
          <SyncBadge sync={sync} />
        </div>
        <p className="num text-4xl font-bold tracking-tight">{money(total)}</p>
        {pendingTotal > 0 && (
          <p className="num mt-1 text-[15px] text-gray-600">
            Te quedan <b className="font-semibold text-gray-900">{money(roundMoney(total - pendingTotal))}</b> tras los pagos del mes
          </p>
        )}
        {positive > 0 && (
          <div className="mt-3 flex gap-0.5 h-2 rounded-full overflow-hidden" aria-hidden="true">
            {ACCOUNT_ORDER.map(a => <span key={a} className={ACCOUNTS[a].dot} style={{ width: `${(Math.max(0, state[a]) / positive) * 100}%` }} />)}
          </div>
        )}
      </header>

      <section className="space-y-3" aria-label="Neto por cuenta: saldo menos pagos del mes">
        {ACCOUNT_ORDER.map(account => {
          const charges = pending
            .filter(c => c.account === account)
            .sort((a, b) => (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity));
          const owed = roundMoney(charges.reduce((acc, c) => acc + c.expense.value, 0));
          const balance = state[account];
          const net = roundMoney(balance - owed);
          const share = total > 0 ? Math.round((balance / total) * 100) : 0;
          const { label, detail, card } = ACCOUNTS[account];

          const summary = (
            <>
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-[15px] font-semibold">{label} <span className="font-normal text-white/90">{detail}</span></span>
                {share > 0 && <span className="num text-sm text-white/90">{share}%</span>}
              </span>
              <span className="flex flex-wrap items-center gap-x-2 mt-1">
                <span className="num text-3xl font-bold tracking-tight">{money(net)}</span>
                {net < 0 && <span className="text-xs font-semibold bg-white text-red-700 px-2 py-0.5 rounded-full">En negativo</span>}
              </span>
            </>
          );

          if (charges.length === 0) {
            return (
              <div key={account} className={`rounded-2xl p-4 text-white ${card}`}>
                {summary}
                <span className="block mt-2 text-sm text-white/90">Sin pagos por hacer este mes</span>
              </div>
            );
          }

          return (
            <details key={account} className={`group on-color rounded-2xl text-white ${card}`}>
              <summary className="list-none cursor-pointer select-none p-4 rounded-2xl [&::-webkit-details-marker]:hidden">
                {summary}
                <span className="flex items-center justify-between gap-3 mt-2 text-sm">
                  <span className="num text-white/90">Saldo {money(balance)}<br />Por pagar {money(owed)}</span>
                  <span className="shrink-0 font-semibold flex items-center gap-1 bg-white/15 pl-3 pr-2 py-1.5 rounded-full">
                    {charges.length} {charges.length === 1 ? 'pago' : 'pagos'}
                    <IconChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" />
                  </span>
                </span>
              </summary>
              <div className="px-2 pb-2">
              <ul className="bg-black/20 rounded-xl">
                {charges.map(c => (
                  <li key={`${c.expense.id}-${c.dueDate?.getDate()}`} className="flex items-center gap-1 pr-3">
                    <button
                      type="button"
                      onClick={() => onPay(c)}
                      disabled={!c.payable}
                      aria-label={`Marcar ${c.expense.name} como pagado`}
                      className="group/check shrink-0 w-12 h-12 grid place-items-center disabled:opacity-40 disabled:pointer-events-none"
                    >
                      <span className="w-6 h-6 rounded-full border-2 border-white/80 grid place-items-center group-hover/check:bg-white/20 group-active/check:bg-white/40">
                        <IconCheck className="w-3.5 h-3.5 opacity-0 group-hover/check:opacity-100" />
                      </span>
                    </button>
                    <span className="flex-1 min-w-0 py-2">
                      <span className="block text-[15px] font-medium break-words">{c.expense.name}</span>
                      <span className="block text-[13px] text-white/90">{c.dueDate ? shortDate(c.dueDate) : 'Flotante, sin fecha'}</span>
                    </span>
                    <span className="num shrink-0 text-[15px] font-semibold">{money(c.expense.value)}</span>
                  </li>
                ))}
              </ul>
              </div>
            </details>
          );
        })}
      </section>

      <section className="mt-7">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-lg font-bold">Últimos movimientos</h2>
          {state.history.length > 0 && (
            <button type="button" onClick={onShowMovements} className="min-h-[44px] -mr-2 px-2 text-sm font-semibold text-link">Ver todos</button>
          )}
        </div>
        {state.history.length === 0 ? (
          <EmptyState title="Aún no hay movimientos">Toca el botón + para registrar tu primer ingreso o gasto.</EmptyState>
        ) : (
          <ul className="card divide-y divide-gray-100">
            {[...state.history].sort(newestFirst).slice(0, 5).map(t => <MovementRow key={t.id} tx={t} detail={recentDay(new Date(t.date))} onSelect={onSelect} />)}
          </ul>
        )}
      </section>
    </>
  );
};

// Estado de guardado: discreto si todo va bien, visible si hay algo pendiente
export const syncText = (sync: SyncStatus | null) => {
  if (!sync) return null;
  if (sync.mode === 'local') return { text: 'Solo en este dispositivo', tone: 'text-gray-600' };
  if (sync.error) return { text: 'Error al sincronizar', tone: 'text-negative font-semibold' };
  if (sync.pendingWrites) return { text: 'Cambios por subir', tone: 'text-warning font-semibold' };
  if (sync.fromCache) return { text: 'Sin conexión', tone: 'text-gray-600' };
  return { text: 'Sincronizado', tone: 'text-positive' };
};

const SyncBadge: React.FC<{ sync: SyncStatus | null }> = ({ sync }) => {
  const status = syncText(sync);
  return status && <span className={`text-[13px] ${status.tone}`}>{status.text}</span>;
};
