import { AppState, Balances, FixedExpense, Frequency, SplitPercentages, TargetType, Transaction, TransactionType } from './types';
import { INITIAL_STATE } from './constants';

export const roundMoney = (v: number) => Math.round(v * 100) / 100;

export const ZERO_BALANCES: Balances = { ahorro: 0, personales: 0, negocio: 0 };

// Suma exacta de saldos: se opera en centavos enteros para no acumular errores de punto flotante
export const sumBalances = (items: Balances[]): Balances => {
  let a = 0, p = 0, n = 0;
  for (const b of items) {
    a += Math.round(b.ahorro * 100);
    p += Math.round(b.personales * 100);
    n += Math.round(b.negocio * 100);
  }
  return { ahorro: a / 100, personales: p / 100, negocio: n / 100 };
};

const ACCOUNTS = ['ahorro', 'personales', 'negocio'] as const;

// Reparte un monto en centavos enteros (método del mayor residuo) para que
// las tres partes sumen exactamente el monto original, sin crear ni perder centavos.
export const splitAmount = (value: number, cfg: SplitPercentages): Balances => {
  const cents = Math.round(value * 100);
  const totalPct = ACCOUNTS.reduce((acc, k) => acc + cfg[k], 0);
  if (!(totalPct > 0)) return { ahorro: 0, personales: roundMoney(value), negocio: 0 };

  const raw = ACCOUNTS.map(k => (cents * cfg[k]) / totalPct);
  const parts = raw.map(Math.floor);
  let leftover = cents - parts.reduce((a, b) => a + b, 0);
  const byRemainder = raw
    .map((r, i) => ({ i, frac: r - parts[i] }))
    .sort((a, b) => b.frac - a.frac);
  for (let j = 0; leftover > 0; j++, leftover--) parts[byRemainder[j % parts.length].i]++;

  return { ahorro: parts[0] / 100, personales: parts[1] / 100, negocio: parts[2] / 100 };
};

export const addBalances = (a: Balances, b: Balances, sign: 1 | -1 = 1): Balances => ({
  ahorro: roundMoney(a.ahorro + sign * b.ahorro),
  personales: roundMoney(a.personales + sign * b.personales),
  negocio: roundMoney(a.negocio + sign * b.negocio),
});

// Efecto (con signo) de un movimiento sobre cada cuenta.
export const getDelta = (type: TransactionType, target: TargetType, value: number, splitConfig: AppState['splitConfig']): Balances => {
  if (type === 'ingreso' && (target === 'ahorro' || target === 'personales' || target === 'negocio')) {
    return { ...ZERO_BALANCES, [target]: value };
  }
  if (type === 'ingreso') {
    const cfg = target === 'auto_servicio'
      ? splitConfig?.servicio || INITIAL_STATE.splitConfig!.servicio
      : splitConfig?.producto || INITIAL_STATE.splitConfig!.producto;
    return splitAmount(value, cfg);
  }
  return { ...ZERO_BALANCES, [expenseAccount(target)]: -value };
};

export type Account = keyof Balances;

export const isSplitTarget = (target: TargetType) => target.startsWith('auto');

// Datos de un movimiento que se pueden corregir después de registrarlo
export type MovementFields = Pick<Transaction, 'type' | 'value' | 'target' | 'source'>;

// Efecto de un movimiento sobre cada cuenta. Al corregir el monto de un ingreso repartido
// ('previous') se conservan las proporciones con las que se repartió, no las actuales.
export const movementDelta = ({ type, value, target, source }: MovementFields, splitConfig: AppState['splitConfig'], previous?: Transaction): Balances => {
  if (type === 'traspaso') return transferDelta(source!, expenseAccount(target), value);
  const old = previous?.applied;
  const service = (t: TargetType) => t === 'auto_servicio';
  if (old && type === 'ingreso' && previous.type === 'ingreso' && isSplitTarget(target) && isSplitTarget(previous.target)
    && service(target) === service(previous.target) && ACCOUNTS.every(a => old[a] >= 0) && ACCOUNTS.some(a => old[a] > 0)) {
    return value === previous.value ? old : splitAmount(value, old);
  }
  return getDelta(type, target, value, splitConfig);
};

// Pasar dinero de una cuenta a otra: el total no cambia
export const transferDelta = (from: Account, to: Account, value: number): Balances =>
  from === to ? { ...ZERO_BALANCES } : { ...ZERO_BALANCES, [from]: -value, [to]: value };

// Cuenta de la que sale un gasto (los destinos 'auto' de ingresos no aplican: van a personales)
export const expenseAccount = (target: TargetType): Account =>
  target === 'ahorro' || target === 'negocio' ? target : 'personales';

export const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

// Un gasto programado para el día 29-31 se cobra el último día en meses más cortos.
export const effectiveDueDay = (day: number, year: number, month: number) =>
  Math.min(day, daysInMonth(year, month));

// Formato histórico de lastPaidMonthYear: "<mes 0-11>-<año>".
export const monthKey = (year: number, month: number) => `${month}-${year}`;

export const previousMonthKey = (now: Date) => {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return monthKey(d.getFullYear(), d.getMonth());
};

export type Schedule = Pick<FixedExpense, 'day' | 'frequency' | 'day2' | 'startMonth'>;

// Meses entre un cobro y otro
export const FREQUENCY_MONTHS: Record<Frequency, number> = {
  quincenal: 1, mensual: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12,
};

export const frequencyOf = (schedule: Schedule): Frequency => schedule.frequency ?? 'mensual';

// Un cobro concreto de un gasto fijo. 'half' distingue los dos cobros de un mes quincenal.
export interface Occurrence {
  year: number;
  month: number;
  half?: 1 | 2;
  date: Date;
}

// Cobros que tocan en un mes, en orden
export const monthOccurrences = (schedule: Schedule, year: number, month: number): Occurrence[] => {
  const on = (day: number, half?: 1 | 2): Occurrence => ({ year, month, half, date: new Date(year, month, effectiveDueDay(day, year, month), 12) });
  const frequency = frequencyOf(schedule);
  if (frequency === 'quincenal') return [on(schedule.day, 1), on(schedule.day2 ?? 31, 2)];
  return (month - (schedule.startMonth ?? 0)) % FREQUENCY_MONTHS[frequency] === 0 ? [on(schedule.day)] : [];
};

// Lugar en el tiempo de un cobro y de lastPaidMonthYear, para compararlos: dos lugares por mes,
// y el segundo significa "mes completo".
const position = (year: number, month: number, half: 1 | 2 = 2) => (year * 12 + month) * 2 + half - 1;

const paidPosition = (key: string | undefined): number | null => {
  const m = /^(\d{1,2})-(\d{4})(-1)?$/.exec(key || '');
  return m ? position(Number(m[2]), Number(m[1]), m[3] ? 1 : 2) : null;
};

const isCovered = (expense: FixedExpense, o: Occurrence) =>
  (paidPosition(expense.lastPaidMonthYear) ?? -1) >= position(o.year, o.month, o.half);

// lastPaidMonthYear con ese cobro ya hecho
export const keyPaid = ({ year, month, half }: Occurrence) => `${monthKey(year, month)}${half === 1 ? '-1' : ''}`;

// lastPaidMonthYear con ese cobro como el siguiente pendiente
export const keyBefore = ({ year, month, half }: Occurrence) =>
  half === 2 ? `${monthKey(year, month)}-1` : previousMonthKey(new Date(year, month, 1));

const isPast = (o: Occurrence, now: Date) =>
  o.date.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

export type DueCharge = Occurrence & { expense: FixedExpense };

// Cargos pendientes de gastos fijos, incluyendo los atrasados de cuando no se abrió la app,
// ordenados del más antiguo al más reciente.
export const getDueCharges = (expenses: FixedExpense[], now: Date = new Date()): DueCharge[] => {
  const currentIdx = now.getFullYear() * 12 + now.getMonth();
  const charges: DueCharge[] = [];

  for (const expense of expenses) {
    if (expense.isFloating) continue;
    const paid = paidPosition(expense.lastPaidMonthYear);
    // Sin pago registrado (datos anteriores): solo se evalúa el mes en curso.
    for (let idx = paid === null ? currentIdx : Math.floor(paid / 2); idx <= currentIdx; idx++) {
      for (const o of monthOccurrences(expense, Math.floor(idx / 12), idx % 12)) {
        if (isCovered(expense, o)) continue;
        if (idx === currentIdx && o.date.getDate() > now.getDate()) continue;
        charges.push({ expense, ...o });
      }
    }
  }

  return charges.sort((a, b) => a.date.getTime() - b.date.getTime());
};

export interface PendingCharge {
  expense: FixedExpense;
  account: Account;
  dueDate: Date | null; // null = gasto flotante (sin fecha)
  payable: boolean; // falso en la segunda quincena mientras la primera siga pendiente: se pagan en orden
}

// lastPaidMonthYear inicial de un gasto fijo recién programado: lo que ya pasó se da por cubierto
// y el primer cobro es el siguiente que toque, contando el de hoy.
export const initialLastPaid = (schedule: Schedule, now: Date = new Date()): string => {
  const next = monthOccurrences(schedule, now.getFullYear(), now.getMonth()).find(o => !isPast(o, now));
  return next ? keyBefore(next) : monthKey(now.getFullYear(), now.getMonth());
};

const sameSchedule = (a: Schedule, b: Schedule) =>
  a.day === b.day && frequencyOf(a) === frequencyOf(b) && a.day2 === b.day2 && a.startMonth === b.startMonth;

// lastPaidMonthYear al guardar un gasto fijo. Si cambia su calendario, no se cobran fechas que ya
// pasaron ni se repite lo que ya estaba cubierto.
export const lastPaidOnSave = (schedule: Schedule, previous?: FixedExpense, now: Date = new Date()): string => {
  const initial = initialLastPaid(schedule, now);
  if (!previous || previous.isFloating) return initial;
  if (sameSchedule(schedule, previous)) return previous.lastPaidMonthYear;
  return (paidPosition(previous.lastPaidMonthYear) ?? -1) > paidPosition(initial)! ? previous.lastPaidMonthYear : initial;
};

// Siguiente cobro de un gasto fijo, de hoy en adelante
export const nextOccurrence = (expense: FixedExpense, now: Date = new Date()): Occurrence | undefined => {
  for (let i = 0; i <= 24; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const next = monthOccurrences(expense, d.getFullYear(), d.getMonth()).find(o => !isCovered(expense, o) && !isPast(o, now));
    if (next) return next;
  }
};

// Id de un cobro de un gasto fijo. Es el mismo si lo cobra la app en su fecha o si se paga por
// adelantado, así un cobro nunca se hace dos veces (ni desde dos dispositivos).
export const fixedChargeId = (expenseId: string, { year, month, half }: Occurrence) =>
  `fixed_${expenseId}_${year}_${month + 1}${half ? `_${half}` : ''}`;

// Id del pago de un gasto flotante: si dos dispositivos lo pagan a la vez, cuenta una sola vez
const FLOATING_ID = 'float_';
const FLOATING_PREFIX = '[EJECUTADO] ';
const FLOATING_TAG = 'flotante'; // etiqueta del cargo cuando el gasto no tenía ninguna

export const floatingCharge = (expense: FixedExpense) => ({
  id: `${FLOATING_ID}${expense.id}`,
  description: `${FLOATING_PREFIX}${expense.name}`,
  tags: expense.tags?.length ? expense.tags : [FLOATING_TAG],
});

// El gasto flotante tal como estaba antes de pagarse, para regresarlo a la lista al deshacer
export const floatingFromCharge = (tx: Transaction): FixedExpense | null => {
  if (!tx.id.startsWith(FLOATING_ID) || !tx.description?.startsWith(FLOATING_PREFIX)) return null;
  return {
    id: tx.id.slice(FLOATING_ID.length),
    name: tx.description.slice(FLOATING_PREFIX.length),
    value: tx.value,
    day: 1, // un flotante no usa el día
    target: tx.target,
    tags: tx.tags.length === 1 && tx.tags[0] === FLOATING_TAG ? [] : tx.tags,
    lastPaidMonthYear: '',
    isFloating: true,
  };
};

// Último cobro de este mes si se pagó antes de su fecha: se puede desmarcar mientras la fecha no llegue
export const earlyPaid = (expense: FixedExpense, history: Transaction[], now: Date = new Date()): Occurrence | undefined => {
  if (expense.isFloating) return undefined;
  const last = monthOccurrences(expense, now.getFullYear(), now.getMonth()).filter(o => isCovered(expense, o)).pop();
  if (!last || last.date.getDate() <= now.getDate()) return undefined;
  const id = fixedChargeId(expense.id, last);
  return history.some(t => t.id === id) ? last : undefined;
};

// Gasto fijo que este movimiento pagó por adelantado, si su fecha aún no llega
export const earlyPaidBy = (tx: Transaction, expenses: FixedExpense[], now: Date = new Date()): { expense: FixedExpense; occurrence: Occurrence } | undefined => {
  for (const expense of expenses) {
    const occurrence = earlyPaid(expense, [tx], now);
    if (occurrence) return { expense, occurrence };
  }
};

// Cobros de este mes que ya están en el historial
export const paidThisMonth = (expense: FixedExpense, history: Transaction[], now: Date = new Date()): Occurrence[] => {
  if (expense.isFloating) return [];
  const year = now.getFullYear();
  const month = now.getMonth();
  return monthOccurrences(expense, year, month).filter(o => isCovered(expense, o)).filter(o => {
    const id = fixedChargeId(expense.id, o);
    return history.some(t => {
      if (t.id === id) return true;
      // Datos antiguos, cuando solo había mensuales: el cargo se reconoce por su descripción
      const d = new Date(t.date);
      const name = t.description?.replace(/ \((adelantado|atrasado [\d/]+)\)$/, '');
      return !expense.frequency && name === `[FIJO] ${expense.name}` && d.getMonth() === month && d.getFullYear() === year;
    });
  });
};

// Pagos aún por descontar este mes: los flotantes siempre, y los fijos cuya fecha de este
// mes no ha llegado (los ya vencidos se cobran solos y quedan en el historial).
export const getPendingCharges = (expenses: FixedExpense[], now: Date = new Date()): PendingCharge[] =>
  expenses.flatMap<PendingCharge>(expense => {
    const account = expenseAccount(expense.target);
    if (expense.isFloating) return [{ expense, account, dueDate: null, payable: true }];
    return monthOccurrences(expense, now.getFullYear(), now.getMonth())
      .filter(o => !isCovered(expense, o) && !isPast(o, now))
      .map((o, i) => ({ expense, account, dueDate: o.date, payable: i === 0 }));
  });
