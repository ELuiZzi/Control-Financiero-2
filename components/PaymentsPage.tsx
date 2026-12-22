import React from 'react';
import { FixedExpense, Transaction } from '../types';
import { expenseAccount, fixedChargeId, getPendingCharges, isPaidEarly, monthKey, PendingCharge, roundMoney } from '../finance';
import { ACCOUNTS, ACCOUNT_ORDER, daysBetween, money, shortDate } from '../format';
import { AccountDot, EmptyState, PageHeader } from './ui';
import { IconCheck, IconChevronRight, IconPlus } from './Icons';

interface PaymentsPageProps {
  expenses: FixedExpense[];
  history: Transaction[];
  onPay: (charge: PendingCharge) => void;
  onUnpay: (expense: FixedExpense) => void;
  onEdit: (expense: FixedExpense) => void;
  onNew: () => void;
}

const dueText = (due: Date, now: Date) => {
  const days = daysBetween(now, due);
  const when = days <= 0 ? 'hoy' : days === 1 ? 'mañana' : `en ${days} días`;
  return `${shortDate(due)}, ${when}`;
};

export const PaymentsPage: React.FC<PaymentsPageProps> = ({ expenses, history, onPay, onUnpay, onEdit, onNew }) => {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  // ¿Ya se cobró este mes? (cargo con su id fijo, o por descripción en datos antiguos)
  const isCharged = (ex: FixedExpense) => {
    const id = fixedChargeId(ex.id, year, month);
    return history.some(t => {
      if (t.id === id) return true;
      const d = new Date(t.date);
      return t.description?.startsWith(`[FIJO] ${ex.name}`) && d.getMonth() === month && d.getFullYear() === year;
    });
  };

  const pending = getPendingCharges(expenses, now)
    .sort((a, b) => (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity));
  const covered = expenses
    .filter(ex => !ex.isFloating && ex.lastPaidMonthYear === monthKey(year, month))
    .sort((a, b) => a.day - b.day);
  const paid = covered.filter(ex => isPaidEarly(ex, now) || isCharged(ex));
  // Se programaron con un día que ya había pasado: el primer cobro es el mes siguiente
  const nextMonth = covered.filter(ex => !paid.includes(ex));

  const total = roundMoney(pending.reduce((acc, c) => acc + c.expense.value, 0));
  const byAccount = ACCOUNT_ORDER
    .map(account => ({ account, owed: roundMoney(pending.filter(c => c.account === account).reduce((acc, c) => acc + c.expense.value, 0)) }))
    .filter(x => x.owed > 0);

  const row = (ex: FixedExpense, detail: string, before: React.ReactNode, urgent = false) => {
    const account = expenseAccount(ex.target);
    return (
      <li key={ex.id} className="flex items-center">
        {before}
        <button type="button" onClick={() => onEdit(ex)} aria-label={`Editar ${ex.name}`} className="flex-1 min-w-0 flex items-center gap-2 text-left py-3 pr-3 min-h-[60px]">
          <span className="flex-1 min-w-0">
            <span className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="min-w-0 font-medium break-words">{ex.name}</span>
              <span className="num shrink-0 font-semibold">{money(ex.value)}</span>
            </span>
            <span className="flex items-center gap-1.5 text-[13px] text-gray-600">
              <AccountDot account={account} />
              <span>{ACCOUNTS[account].label} · <span className={urgent ? 'font-semibold text-negative' : ''}>{detail}</span></span>
            </span>
          </span>
          <IconChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
        </button>
      </li>
    );
  };

  return (
    <>
      <PageHeader title="Pagos">
        <button type="button" onClick={onNew} className="btn-primary min-h-[44px] pl-3">
          <IconPlus className="w-5 h-5" /> Programar
        </button>
      </PageHeader>

      {expenses.length === 0 ? (
        <EmptyState title="No tienes pagos programados">
          Programa tus gastos fijos (renta, internet) para que se descuenten solos cada mes.
        </EmptyState>
      ) : (
        <div className="space-y-7">
          <section>
            <div className="mb-3">
              <h2 className="text-[15px] text-gray-600">Por pagar este mes</h2>
              <p className="num text-3xl font-bold tracking-tight">{money(total)}</p>
              {byAccount.length > 0 && (
                <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-700">
                  {byAccount.map(({ account, owed }) => (
                    <span key={account} className="num flex items-center gap-1.5"><AccountDot account={account} />{ACCOUNTS[account].label} {money(owed)}</span>
                  ))}
                </p>
              )}
            </div>
            {pending.length === 0 ? (
              <EmptyState title="Todo pagado este mes" />
            ) : (
              <ul className="card divide-y divide-gray-100">
                {pending.map(c => row(
                  c.expense,
                  c.dueDate ? dueText(c.dueDate, now) : 'Flotante, sin fecha',
                  <button type="button" onClick={() => onPay(c)} aria-label={`Marcar ${c.expense.name} como pagado`} className="group shrink-0 w-14 h-14 grid place-items-center">
                    <span className="w-7 h-7 rounded-full border-2 border-gray-400 grid place-items-center text-gray-900 group-hover:border-gray-900 group-active:bg-gray-200">
                      <IconCheck className="w-4 h-4 opacity-0 group-hover:opacity-100" />
                    </span>
                  </button>,
                  !!c.dueDate && daysBetween(now, c.dueDate) <= 3,
                ))}
              </ul>
            )}
          </section>

          {paid.length > 0 && (
            <section>
              <h2 className="text-lg font-bold mb-2">Pagados</h2>
              <ul className="card divide-y divide-gray-100">
                {paid.map(ex => {
                  const mark = <span className="w-7 h-7 rounded-full bg-emerald-700 text-white grid place-items-center"><IconCheck className="w-4 h-4" /></span>;
                  return isPaidEarly(ex, now)
                    ? row(ex, `adelantado, vencía el día ${ex.day}`, (
                        <button type="button" onClick={() => onUnpay(ex)} aria-label={`Desmarcar pago de ${ex.name}`} className="shrink-0 w-14 h-14 grid place-items-center">{mark}</button>
                      ))
                    : row(ex, `día ${ex.day} de cada mes`, <span className="shrink-0 w-14 h-14 grid place-items-center" aria-hidden="true">{mark}</span>);
                })}
              </ul>
            </section>
          )}

          {nextMonth.length > 0 && (
            <section>
              <h2 className="text-lg font-bold mb-2">Empiezan el próximo mes</h2>
              <ul className="card divide-y divide-gray-100">
                {nextMonth.map(ex => row(ex, `día ${ex.day}`, <span className="w-4 shrink-0" />))}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  );
};
