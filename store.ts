import { create } from 'zustand';
import { AppState, Balances, Transaction, TransactionType, TargetType, FixedExpense, SplitConfig } from './types';
import { INITIAL_STATE } from './constants';
import { Account, addBalances, earlyPaid, earlyPaidBy, fixedChargeId, floatingCharge, floatingFromCharge, getDelta, getDueCharges, keyBefore, keyPaid, lastPaidOnSave, movementDelta, MovementFields, nextOccurrence, roundMoney, transferDelta } from './finance';
import { applyOps, emptyLedger, Ledger, LedgerOp, LedgerTransaction, ledgerFromState, stateFromLedger } from './ledger';
import { Repo, SyncStatus } from './repo';
import { generateId } from './utils';

// Lo que se captura de un pago; el resto lo lleva la app
export type FixedExpenseFields = Omit<FixedExpense, 'id' | 'lastPaidMonthYear'>;

interface Actions {
  connect: (repo: Repo) => () => void;
  replaceState: (state: AppState) => void;
  addTransaction: (amount: number, type: TransactionType, target: TargetType, description: string, tags?: string[], date?: string) => void;
  addTransfer: (amount: number, from: Account, to: Account, description: string, date?: string) => void;
  addFixedExpense: (fields: FixedExpenseFields) => void;
  editFixedExpense: (id: string, fields: FixedExpenseFields) => void;
  deleteFixedExpense: (id: string) => void;
  processFloatingExpense: (id: string) => void;
  processFixedExpensesForToday: () => void;
  payFixedExpenseNow: (id: string) => void;
  unpayFixedExpense: (id: string) => void;
  updateTransaction: (id: string, fields: MovementFields & Pick<Transaction, 'description' | 'tags' | 'date'>) => void;
  removeTransaction: (id: string) => void;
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

    addTransaction: (amount, type, target, description, tags = [], date = new Date().toISOString()) => {
      const value = roundMoney(amount);
      if (!(value > 0)) return;
      const applied = getDelta(type, target, value, splitConfig());
      const tx = newTx({
        id: generateId(),
        date,
        type,
        value,
        target,
        tags,
        description: description.trim() || undefined,
        applied,
      }, addBalances(get(), applied));
      commit([{ kind: 'putTx', tx }]);
    },

    addTransfer: (amount, from, to, description, date = new Date().toISOString()) => {
      const value = roundMoney(amount);
      if (!(value > 0) || from === to) return;
      const applied = transferDelta(from, to, value);
      const tx = newTx({
        id: generateId(),
        date,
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

    addFixedExpense: (fields) => {
      if (!(fields.value > 0)) return;
      const lastPaidMonthYear = fields.isFloating ? '' : lastPaidOnSave(fields);
      commit([{ kind: 'putFixed', expense: { id: generateId(), ...fields, lastPaidMonthYear } }]);
    },

    editFixedExpense: (id, fields) => {
      const ex = get().fixedExpenses.find(e => e.id === id);
      if (!ex || !(fields.value > 0)) return;
      const lastPaidMonthYear = fields.isFloating ? ex.lastPaidMonthYear : lastPaidOnSave(fields, ex);
      commit([{ kind: 'putFixed', expense: { id, ...fields, lastPaidMonthYear } }]);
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

      let balances: Balances = { ahorro: get().ahorro, personales: get().personales, negocio: get().negocio };
      const ops: LedgerOp[] = [];
      const paidKeys: Record<string, string> = {};
      const baseOrder = Date.now();

      // Se aplican en orden cronológico para que cada balancesSnapshot sea consistente.
      charges.forEach((charge, i) => {
        const { expense: ex, year, month, date } = charge;
        const onTime = year === now.getFullYear() && month === now.getMonth();
        const applied = getDelta('gasto', ex.target, ex.value, splitConfig());
        balances = addBalances(balances, applied);
        ops.push({
          kind: 'putTx',
          tx: newTx({
            // id fijo por cobro: el mismo cargo nunca se registra dos veces
            id: fixedChargeId(ex.id, charge),
            date: date.toISOString(),
            type: 'gasto',
            value: ex.value,
            target: ex.target,
            tags: ex.tags && ex.tags.length > 0 ? ex.tags : ['gasto_fijo'],
            description: onTime ? `[FIJO] ${ex.name}` : `[FIJO] ${ex.name} (atrasado ${month + 1}/${year})`,
            applied,
          }, balances, baseOrder + i),
        });
        paidKeys[ex.id] = keyPaid(charge);
      });

      fixedExpenses.forEach(ex => {
        if (paidKeys[ex.id]) ops.push({ kind: 'putFixed', expense: { ...ex, lastPaidMonthYear: paidKeys[ex.id] } });
      });
      commit(ops);
    },

    // Paga hoy un gasto programado. Los fijos quedan marcados como pagados y ese cobro no se
    // repite en su fecha; los flotantes se ejecutan como siempre.
    payFixedExpenseNow: (id) => {
      const target = get().fixedExpenses.find(e => e.id === id);
      if (!target) return;
      if (target.isFloating) { get().processFloatingExpense(id); return; }

      // Primero se cobra lo que ya venció (atrasados incluidos)
      get().processFixedExpensesForToday();
      const ex = get().fixedExpenses.find(e => e.id === id);
      const now = new Date();
      const next = ex && nextOccurrence(ex, now);
      // Solo se adelanta lo de este mes; si ya se pagó, no hay nada que hacer
      if (!next || next.month !== now.getMonth() || next.year !== now.getFullYear()) return;

      const applied = getDelta('gasto', ex.target, ex.value, splitConfig());
      const tx = newTx({
        id: fixedChargeId(ex.id, next),
        date: now.toISOString(),
        type: 'gasto',
        value: ex.value,
        target: ex.target,
        tags: ex.tags && ex.tags.length > 0 ? ex.tags : ['gasto_fijo'],
        description: `[FIJO] ${ex.name} (adelantado)`,
        applied,
      }, addBalances(get(), applied));
      commit([{ kind: 'putTx', tx }, { kind: 'putFixed', expense: { ...ex, lastPaidMonthYear: keyPaid(next) } }]);
    },

    // Desmarca un pago adelantado (solo antes de su fecha): vuelve a quedar pendiente
    unpayFixedExpense: (id) => {
      const ex = get().fixedExpenses.find(e => e.id === id);
      const early = ex && earlyPaid(ex, get().history);
      if (!early) return;
      commit([
        { kind: 'deleteTx', id: fixedChargeId(ex.id, early) },
        { kind: 'putFixed', expense: { ...ex, lastPaidMonthYear: keyBefore(early) } },
      ]);
    },

    // Corrige un movimiento conservando su id y su orden de registro
    updateTransaction: (id, { type, value: amount, target, source, description, tags, date }) => {
      const old = get().ledger.transactions.find(t => t.id === id);
      const value = roundMoney(amount);
      if (!old || !(value > 0)) return;
      const applied = movementDelta({ type, value, target, source }, splitConfig(), old);
      const { balancesSnapshot, source: _, ...rest } = old; // el saldo guardado de entonces ya no aplica
      commit([{
        kind: 'putTx',
        tx: { ...rest, date, type, value, target, ...(type === 'traspaso' && { source }), description: description?.trim() || undefined, tags, applied },
      }]);
    },

    // Como los saldos se derivan del historial, borrar o deshacer es simplemente quitar el movimiento
    removeTransaction: (id) => {
      const tx = get().ledger.transactions.find(t => t.id === id);
      if (!tx) return;
      const ops: LedgerOp[] = [{ kind: 'deleteTx', id }];
      // Si era el pago de un flotante, regresa a la lista de pagos
      const floating = floatingFromCharge(tx);
      if (floating && !get().fixedExpenses.some(e => e.id === floating.id)) ops.push({ kind: 'putFixed', expense: floating });
      // Si era el pago adelantado de un gasto fijo cuya fecha aún no llega, vuelve a quedar pendiente
      const early = earlyPaidBy(tx, get().fixedExpenses);
      if (early) ops.push({ kind: 'putFixed', expense: { ...early.expense, lastPaidMonthYear: keyBefore(early.occurrence) } });
      commit(ops);
    },

    updateSplitConfig: (config) => {
      if (config) commit([{ kind: 'setSplit', splitConfig: config as SplitConfig }]);
    },

    resetState: () => commit([{ kind: 'replace', ledger: emptyLedger() }]),
  };
});
