import { TargetType, Transaction } from './types';
import { Account } from './finance';

const LOCALE = 'es-MX';

export const money = (v: number) =>
  `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Monto escrito por la persona ("1,500.50", "$ 20"); NaN si no es un número
export const parseAmount = (text: string) => parseFloat(text.replace(/[^0-9.-]+/g, ''));

export const shortDate = (d: Date) => d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });

// Con el año solo si no es el actual
export const shortDateYear = (d: Date, now = new Date()) =>
  d.getFullYear() === now.getFullYear() ? shortDate(d) : `${shortDate(d)} ${d.getFullYear()}`;

export const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export const longDate = (d: Date) => d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });

export const time = (d: Date) => d.toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' });

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const daysBetween = (from: Date, to: Date) =>
  Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86_400_000);

// Fecha local como la usa <input type="date"> (aaaa-mm-dd)
export const dayValue = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Fecha de un movimiento a partir del día elegido. Al corregir uno se conserva su hora; uno nuevo
// lleva la hora actual si es de hoy, o mediodía si es de otro día. Nunca queda en el futuro.
export const movementDate = (day: string, original?: string, now = new Date()): string => {
  const from = original ? new Date(original) : null;
  if (from && dayValue(from) === day) return original!;
  if (!from && day === dayValue(now)) return now.toISOString();
  const [y, m, d] = day.split('-').map(Number);
  const date = from ? new Date(y, m - 1, d, from.getHours(), from.getMinutes(), from.getSeconds()) : new Date(y, m - 1, d, 12);
  return new Date(Math.min(date.getTime(), now.getTime())).toISOString();
};

export const newestFirst = (a: Transaction, b: Transaction) => new Date(b.date).getTime() - new Date(a.date).getTime();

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
