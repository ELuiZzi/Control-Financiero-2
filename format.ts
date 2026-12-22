import { TargetType, Transaction } from './types';
import { Account } from './finance';

const LOCALE = 'es-MX';

export const money = (v: number) =>
  `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Monto escrito por la persona ("1,500.50", "$ 20"); NaN si no es un número
export const parseAmount = (text: string) => parseFloat(text.replace(/[^0-9.-]+/g, ''));

export const shortDate = (d: Date) => d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });

export const longDate = (d: Date) => d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });

export const time = (d: Date) => d.toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' });

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const daysBetween = (from: Date, to: Date) =>
  Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86_400_000);

// "Hoy", "Ayer", "vie 19 de diciembre" (con año si no es el actual)
export const dayTitle = (d: Date, now = new Date()) => {
  const ago = daysBetween(d, now);
  if (ago === 0) return 'Hoy';
  if (ago === 1) return 'Ayer';
  const text = d.toLocaleDateString(LOCALE, {
    weekday: 'long', day: 'numeric', month: 'long',
    ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// Nombre y color de cada cuenta, iguales en toda la app
export const ACCOUNTS: Record<Account, { label: string; detail: string; card: string; dot: string; selected: string }> = {
  negocio: { label: 'Lumtech', detail: 'Negocio', card: 'bg-blue-700', dot: 'bg-blue-600 dark:bg-blue-500', selected: 'border-blue-700 bg-blue-50 text-blue-900 dark:border-blue-400 dark:bg-blue-950 dark:text-blue-100' },
  personales: { label: 'Personal', detail: 'Operativo', card: 'bg-slate-600', dot: 'bg-slate-500 dark:bg-slate-400', selected: 'border-slate-600 bg-slate-100 text-slate-900 dark:border-slate-400 dark:bg-slate-800 dark:text-slate-100' },
  ahorro: { label: 'Reserva', detail: 'Ahorro intocable', card: 'bg-emerald-700', dot: 'bg-emerald-600 dark:bg-emerald-500', selected: 'border-emerald-700 bg-emerald-50 text-emerald-900 dark:border-emerald-400 dark:bg-emerald-950 dark:text-emerald-100' },
};

export const ACCOUNT_ORDER: Account[] = ['negocio', 'personales', 'ahorro'];

export const TYPE_LABEL: Record<Transaction['type'], string> = { ingreso: 'Ingreso', gasto: 'Gasto', traspaso: 'Traspaso' };

export const targetLabel = (target: TargetType) => {
  if (target === 'auto' || target === 'auto_producto') return 'Repartido (producto)';
  if (target === 'auto_servicio') return 'Repartido (servicio)';
  return ACCOUNTS[target].label;
};
