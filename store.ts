import { create } from 'zustand';
import { AppState, Balances, TransactionType, TargetType, FixedExpense, SplitConfig } from './types';
import { INITIAL_STATE } from './constants';
import { Account, addBalances, effectiveDueDay, fixedChargeId, floatingCharge, floatingFromCharge, getDelta, getDueCharges, initialLastPaid, isPaidEarly, monthKey, previousMonthKey, roundMoney, transferDelta } from './finance';
import { applyOps, emptyLedger, Ledger, LedgerOp, LedgerTransaction, ledgerFromState, stateFromLedger } from './ledger';
import { Repo, SyncStatus } from './repo';
import { generateId } from './utils';

interface Actions {
  connect: (repo: Repo) => () => void;
  replaceState: (state: AppState) => void;
  addTransaction: (amount: number, type: TransactionType, target: TargetType, description: string, tags?: string[]) => void;
  addTransfer: (amount: number, from: Account, to: Account, description: string) => void;
  addFixedExpense: (name: string, value: number, day: number, target: TargetType, tags: string[], isFloating?: boolean) => void;
  editFixedExpense: (id: string, name: string, value: number, day: number, target: TargetType, tags: string[], isFloating?: boolean) => void;
  deleteFixedExpense: (id: string) => void;
  processFloatingExpense: (id: string) => void;
  processFixedExpensesForToday: () => void;
  payFixedExpenseNow: (id: string) => void;
  unpayFixedExpense: (id: string) => void;
  undoLastTransaction: () => void;
  updateSplitConfig: (config: AppState['splitConfig']) => void;
  resetState: () => void;
}

type StoreState = AppState & Actions & {
  ledger: Ledger;
  sync: SyncStatus | null;
};

let repo: Repo | null = null;

const initialLedger = ledgerFromState(INITIAL_STATE);

export const useStore = create<StoreState>((set, get) => {
  const setLedger = (ledger: Ledger) => set({ ledger, ...stateFromLedger(ledger) });

  // Aplica los cambios al instante en pantalla y los manda al almacenamiento activo
  const commit = (ops: LedgerOp[]) => {
    if (ops.length === 0) return;
    setLedger(applyOps(get().ledger, ops));
    repo?.apply(ops);
  };

  const newTx = (fields: Omit<LedgerTransaction, 'balancesSnapshot' | 'order'>, balancesAfter: Balances, order = Date.now()): LedgerTransaction => ({
    ...fields,
    balancesSnapshot: balancesAfter,
    order,
  });

  const splitConfig = () => get().ledger.splitConfig;

  return {
    ...stateFromLedger(initialLedger),
    ledger: initialLedger,
    sync: null,

    connect: (r) => {
      repo = r;
      const unsubscribe = r.subscribe(setLedger, sync => set({ sync }));
      return () => {
        unsubscribe();
        if (repo === r) repo = null;
      };
    },

    // Importar respaldo, restaurar un punto o migrar: reemplaza todo conservando los saldos exactos
    replaceState: (state) => commit([{ kind: 'replace', ledger: ledgerFromState(state) }]),

    addTransaction: (amount, type, target, description, tags = []) => {
      const value = roundMoney(amount);
      if (!(value > 0)) return;
      const applied = getDelta(type, target, value, splitConfig());
      const tx = newTx({
        id: generateId(),
        date: new Date().toISOString(),
        type,
        value,
        target,
        tags,
        description: description.trim() || undefined,
        applied,
      }, addBalances(get(), applied));
      commit([{ kind: 'putTx', tx }]);
    },

    addTransfer: (amount, from, to, description) => {
      const value = roundMoney(amount);
      if (!(value > 0) || from === to) return;
      const applied = transferDelta(from, to, value);
      const tx = newTx({
        id: generateId(),
        date: new Date().toISOString(),
        type: 'traspaso',
        value,
        source: from,
        target: to,
        tags: [],
        description: description.trim() || undefined,
        applied,
      }, addBalances(get(), applied));
      commit([{ kind: 'putTx', tx }]);
    },

    addFixedExpense: (name, value, day, target, tags, isFloating = false) => {
      if (!(value > 0)) return;
      // Si su día de este mes ya pasó, el primer cobro es el mes siguiente
      const lastPaidMonthYear = isFloating ? '' : initialLastPaid(day, new Date());
      const expense: FixedExpense = { id: generateId(), name, value, day, target, tags, lastPaidMonthYear, isFloating };
      commit([{ kind: 'putFixed', expense }]);
    },

    editFixedExpense: (id, name, value, day, target, tags, isFloating = false) => {
      if (!(value > 0)) return;
      const ex = get().fixedExpenses.find(e => e.id === id);
      if (!ex) return;
      const now = new Date();
      const currentMY = monthKey(now.getFullYear(), now.getMonth());
      let lastPaidMonthYear = ex.lastPaidMonthYear;
      if (ex.isFloating && !isFloating) {
        // Un flotante convertido en fijo se programa como uno nuevo, sin meses atrasados
        lastPaidMonthYear = initialLastPaid(day, now);
      } else if (!isFloating && day !== ex.day && ex.lastPaidMonthYear !== currentMY && initialLastPaid(day, now) === currentMY) {
        // Cambiar el día a uno que ya pasó (sin haberse cobrado este mes) lo pasa al mes siguiente
        lastPaidMonthYear = currentMY;
      }
      commit([{ kind: 'putFixed', expense: { ...ex, name, value, day, target, tags, isFloating, lastPaidMonthYear } }]);
    },

    deleteFixedExpense: (id) => commit([{ kind: 'deleteFixed', id }]),

    processFloatingExpense: (id) => {
      const expense = get().fixedExpenses.find(e => e.id === id);
      if (!expense) return;
      const applied = getDelta('gasto', expense.target, expense.value, splitConfig());
      const tx = newTx({
        ...floatingCharge(expense),
        date: new Date().toISOString(),
        type: 'gasto',
        value: expense.value,
        target: expense.target,
        applied,
      }, addBalances(get(), applied));
      commit([{ kind: 'putTx', tx }, { kind: 'deleteFixed', id }]);
    },

    processFixedExpensesForToday: () => {
      const { fixedExpenses } = get();
      if (!fixedExpenses || fixedExpenses.length === 0) return;

      const now = new Date();
      const charges = getDueCharges(fixedExpenses, now);
      if (charges.length === 0) return;

      const currentMY = monthKey(now.getFullYear(), now.getMonth());
      let balances: Balances = { ahorro: get().ahorro, personales: get().personales, negocio: get().negocio };
      const ops: LedgerOp[] = [];
      const paidMonths: Record<string, string> = {};
      const baseOrder = Date.now();

      // Se aplican en orden cronológico para que cada balancesSnapshot sea consistente.
      charges.forEach(({ expense: ex, year, month, date }, i) => {
        const paidMY = monthKey(year, month);
        const applied = getDelta('gasto', ex.target, ex.value, splitConfig());
        balances = addBalances(balances, applied);
        ops.push({
          kind: 'putTx',
          tx: newTx({
            // id fijo por gasto y mes: el mismo cargo nunca se registra dos veces
            id: fixedChargeId(ex.id, year, month),
            date: date.toISOString(),
            type: 'gasto',
            value: ex.value,
            target: ex.target,
            tags: ex.tags && ex.tags.length > 0 ? ex.tags : ['gasto_fijo'],
            description: paidMY === currentMY ? `[FIJO] ${ex.name}` : `[FIJO] ${ex.name} (atrasado ${month + 1}/${year})`,
            applied,
          }, balances, baseOrder + i),
        });
        paidMonths[ex.id] = paidMY;
      });

      fixedExpenses.forEach(ex => {
        if (paidMonths[ex.id]) ops.push({ kind: 'putFixed', expense: { ...ex, lastPaidMonthYear: paidMonths[ex.id] } });
      });
      commit(ops);
    },

    // Como los saldos se derivan del historial, deshacer es simplemente quitar el último movimiento
    // Paga hoy un gasto programado. Los fijos quedan marcados como pagados este mes y no se
    // vuelven a cobrar en su fecha; los flotantes se ejecutan como siempre.
    payFixedExpenseNow: (id) => {
      const target = get().fixedExpenses.find(e => e.id === id);
      if (!target) return;
      if (target.isFloating) { get().processFloatingExpense(id); return; }

      // Primero se cobra lo que ya venció (meses atrasados incluidos)
      get().processFixedExpensesForToday();
      const ex = get().fixedExpenses.find(e => e.id === id);
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth();
      if (!ex || ex.lastPaidMonthYear === monthKey(year, month)) return; // ya pagado este mes

      const applied = getDelta('gasto', ex.target, ex.value, splitConfig());
      const tx = newTx({
        id: fixedChargeId(ex.id, year, month),
        date: now.toISOString(),
        type: 'gasto',
        value: ex.value,
        target: ex.target,
        tags: ex.tags && ex.tags.length > 0 ? ex.tags : ['gasto_fijo'],
        description: `[FIJO] ${ex.name} (adelantado)`,
        applied,
      }, addBalances(get(), applied));
      commit([{ kind: 'putTx', tx }, { kind: 'putFixed', expense: { ...ex, lastPaidMonthYear: monthKey(year, month) } }]);
    },

    // Desmarca un pago adelantado (solo antes de su fecha): vuelve a quedar pendiente
    unpayFixedExpense: (id) => {
      const ex = get().fixedExpenses.find(e => e.id === id);
      const now = new Date();
      if (!ex || !isPaidEarly(ex, now)) return;
      commit([
        { kind: 'deleteTx', id: fixedChargeId(ex.id, now.getFullYear(), now.getMonth()) },
        { kind: 'putFixed', expense: { ...ex, lastPaidMonthYear: previousMonthKey(now) } },
      ]);
    },

    undoLastTransaction: () => {
      const last = get().history[0];
      if (!last) return;
      const ops: LedgerOp[] = [{ kind: 'deleteTx', id: last.id }];
      // Si era el pago de un flotante, regresa a la lista de pagos
      const floating = floatingFromCharge(last);
      if (floating && !get().fixedExpenses.some(e => e.id === floating.id)) ops.push({ kind: 'putFixed', expense: floating });
      // Si era el pago adelantado de un gasto fijo cuya fecha aún no llega, vuelve a quedar pendiente
      const m = /^fixed_(.+)_(\d{4})_(\d{1,2})$/.exec(last.id);
      if (m) {
        const [, exId, y, mo] = m;
        const year = Number(y);
        const month = Number(mo) - 1;
        const ex = get().fixedExpenses.find(e => e.id === exId);
        const dueDate = ex && new Date(year, month, effectiveDueDay(ex.day, year, month));
        if (ex && dueDate && ex.lastPaidMonthYear === monthKey(year, month) && dueDate.getTime() > Date.now()) {
          ops.push({ kind: 'putFixed', expense: { ...ex, lastPaidMonthYear: previousMonthKey(new Date(year, month, 1)) } });
        }
      }
      commit(ops);
    },

    updateSplitConfig: (config) => {
      if (config) commit([{ kind: 'setSplit', splitConfig: config as SplitConfig }]);
    },

    resetState: () => commit([{ kind: 'replace', ledger: emptyLedger() }]),
  };
});
