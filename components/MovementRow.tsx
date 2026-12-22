import React from 'react';
import { Transaction } from '../types';
import { expenseAccount } from '../finance';
import { ACCOUNTS, ACCOUNT_ORDER, money, targetLabel, TYPE_LABEL } from '../format';
import { AccountDot } from './ui';

// Los cargos programados guardan su origen como prefijo de la descripción
const PREFIX = /^\[(FIJO|EJECUTADO)\]\s*/;

export const movementTitle = (t: Transaction) => t.description?.replace(PREFIX, '') || TYPE_LABEL[t.type];

// Cuenta o cuentas que toca: "Personal", "Repartido (producto)", "Lumtech a Personal"
export const movementAccounts = (t: Transaction) => {
  if (t.type === 'ingreso') return targetLabel(t.target);
  const target = ACCOUNTS[expenseAccount(t.target)].label;
  if (t.type === 'gasto') return target;
  return `${t.description ? 'Traspaso de ' : ''}${ACCOUNTS[t.source!].label} a ${target}`;
};

export const movementOrigin = (t: Transaction) => {
  const m = PREFIX.exec(t.description || '');
  return m ? (m[1] === 'FIJO' ? 'Fijo' : 'Flotante') : null;
};

export const MovementRow: React.FC<{ tx: Transaction; detail: string }> = ({ tx, detail }) => {
  const income = tx.type === 'ingreso';
  const transfer = tx.type === 'traspaso';
  const dots = income && tx.target.startsWith('auto') ? ACCOUNT_ORDER
    : transfer ? [tx.source!, expenseAccount(tx.target)]
    : [expenseAccount(tx.target)];
  const meta = [movementAccounts(tx), movementOrigin(tx), detail].filter(Boolean).join(' · ');
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="flex flex-col gap-0.5 shrink-0 w-2.5">
        {dots.map(a => <AccountDot key={a} account={a} />)}
      </span>
      <span className="flex-1 min-w-0">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 text-[15px] font-medium text-gray-900 break-words">{movementTitle(tx)}</span>
          <span className={`num shrink-0 text-[15px] font-semibold ${income ? 'text-emerald-700' : 'text-gray-900'}`}>
            {income ? '+' : transfer ? '' : '−'}{money(tx.value)}
          </span>
        </span>
        <span className="block text-[13px] text-gray-600">{meta}</span>
      </span>
    </li>
  );
};
