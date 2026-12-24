import React, { useState, useEffect, useRef } from 'react';
import { AppState, FixedExpense, Snapshot, Transaction } from './types';
import { INITIAL_STATE } from './constants';
import { DB } from './db';
import { FixedExpenseFields, useStore } from './store';
import { normalizeState, NormalizeResult } from './normalize';
import { generateId } from './utils';
import { earlyPaid, earlyPaidBy, expenseAccount, floatingFromCharge, PendingCharge } from './finance';
import { ACCOUNTS, dayValue, money, shortDate, TYPE_LABEL } from './format';
import { emptyLedger, Ledger, LedgerOp, ledgerFromState } from './ledger';
import { LocalRepo } from './repo';
import { isCloudConfigured } from './cloudConfig';
import type { CloudUser } from './cloud';
import { MovementValues, TransactionForm } from './components/TransactionForm';
import { HomePage } from './components/HomePage';
import { PaymentsPage } from './components/PaymentsPage';
import { PaymentForm } from './components/PaymentForm';
import { MovementsPage } from './components/MovementsPage';
import { movementAccounts, movementOrigin, movementTitle } from './components/MovementRow';
import { MorePage } from './components/MorePage';
import { SplitForm } from './components/SplitForm';
import { BottomNav, Tab } from './components/BottomNav';
import { Sheet } from './components/ui';
import { confirmDialog, FeedbackHost, notify, showToast } from './components/feedback';
import { LoadingScreen, OfflineScreen, SetupScreen, SignInScreen } from './components/CloudGate';

type CloudModule = typeof import('./cloud');

const currentSplit = () => useStore.getState().splitConfig || INITIAL_STATE.splitConfig!;

// Lee y valida un archivo de respaldo exportado por la app (cualquier versión)
const readBackupFile = (file: File): Promise<NormalizeResult | null> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      try {
        resolve(normalizeState(JSON.parse(e.target?.result as string), currentSplit()));
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });

const confirmBackup = async (result: NormalizeResult | null, title: string, message: string, confirmLabel: string): Promise<AppState | null> => {
  if (!result) {
    notify('No se pudo leer el archivo', 'Está dañado o no es un respaldo de esta app.');
    return null;
  }
  const warning = result.skipped > 0 ? `\n\nSe descartarán ${result.skipped} registros inválidos del respaldo.` : '';
  return await confirmDialog({ title, message: message + warning, confirmLabel }) ? result.state : null;
};

export default function App() {
  return (
    <>
      {isCloudConfigured() ? <CloudApp /> : <LocalApp />}
      <FeedbackHost />
    </>
  );
}

// Sin Firebase configurado: los datos viven solo en este dispositivo (como siempre)
function LocalApp() {
  const connect = useStore(s => s.connect);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let disconnect: (() => void) | undefined;
    (async () => {
      const loaded = normalizeState(await DB.loadState(), INITIAL_STATE.splitConfig!);
      if (loaded && loaded.skipped > 0) console.warn(`Se descartaron ${loaded.skipped} registros inválidos al cargar`);
      if (cancelled) return;
      disconnect = connect(new LocalRepo(ledgerFromState(loaded ? loaded.state : INITIAL_STATE)));
      setReady(true);
    })();
    return () => { cancelled = true; disconnect?.(); };
  }, [connect]);

  return ready ? <MainApp /> : <LoadingScreen />;
}

type CloudPhase =
  | { name: 'loading' }
  | { name: 'signedOut' }
  | { name: 'checking' }
  | { name: 'offline'; message?: string }
  | { name: 'setup'; cloud: Ledger | null; local: AppState | null }
  | { name: 'ready' };

// Con Firebase: inicio de sesión → (primera vez en el dispositivo) migración → app
function CloudApp() {
  const connect = useStore(s => s.connect);
  const [cloud, setCloud] = useState<CloudModule | null>(null);
  const [user, setUser] = useState<CloudUser | null | undefined>(undefined);
  const [phase, setPhase] = useState<CloudPhase>({ name: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const disconnectRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    import('./cloud').then(mod => {
      setCloud(mod);
      mod.redirectResult().catch(e => notify('No se pudo iniciar sesión', e?.code || e?.message));
      unsubscribe = mod.watchAuth(u => setUser(u ? { uid: u.uid, email: u.email } : null));
    }).catch(() => setPhase({ name: 'offline', message: 'No se pudo cargar el módulo de la nube. Revisa tu conexión.' }));
    return () => unsubscribe?.();
  }, []);

  useEffect(() => {
    if (!cloud || user === undefined) return;
    if (!user) { setPhase({ name: 'signedOut' }); return; }

    let cancelled = false;
    (async () => {
      const linked = await DB.getCloudLink();
      // Dispositivo ya vinculado a esta cuenta: se usa la nube directamente (funciona sin conexión)
      if (linked === user.uid) { if (!cancelled) start(null, []); return; }

      setPhase({ name: 'checking' });
      let cloudLedger: Ledger | null;
      try {
        cloudLedger = await cloud.readCloudLedger(user.uid);
      } catch (e: any) {
        if (!cancelled) setPhase({ name: 'offline', message: e?.code === 'permission-denied' ? 'La cuenta no tiene permiso para leer los datos. Revisa las reglas de Firestore.' : undefined });
        return;
      }
      // Los datos locales solo se ofrecen si este dispositivo nunca se vinculó a una cuenta
      const local = linked === null && await DB.hasState()
        ? normalizeState(await DB.loadState(), INITIAL_STATE.splitConfig!)?.state ?? null
        : null;
      if (cancelled) return;
      if (cloudLedger && !local) start(cloudLedger, []);
      else setPhase({ name: 'setup', cloud: cloudLedger, local });
    })();
    return () => { cancelled = true; };
  }, [cloud, user, attempt]);

  useEffect(() => () => disconnectRef.current?.(), []);

  const start = (known: Ledger | null, ops: LedgerOp[]) => {
    if (!cloud || !user) return;
    disconnectRef.current?.();
    const repo = new cloud.FirestoreRepo(user.uid, user.email, known);
    if (ops.length) repo.apply(ops); // se encola antes de escuchar: la primera lectura ya los incluye
    disconnectRef.current = connect(repo);
    DB.setCloudLink(user.uid);
    setPhase({ name: 'ready' });
  };

  const signOut = async (pendingWrites = false) => {
    if (!cloud) return;
    if (pendingWrites && !await confirmDialog({
      title: 'Hay cambios sin subir a la nube',
      message: 'Todavía no se envían por falta de conexión. Si cierras sesión ahora se perderán.',
      confirmLabel: 'Cerrar sesión',
      danger: true,
    })) return;
    disconnectRef.current?.();
    disconnectRef.current = null;
    await cloud.signOutAndClear();
    window.location.reload();
  };

  if (phase.name === 'loading' || phase.name === 'checking' || !cloud) {
    return <LoadingScreen text={phase.name === 'checking' ? 'Revisando tu cuenta...' : undefined} />;
  }
  if (phase.name === 'signedOut') return <SignInScreen onSignIn={cloud.signInWithGoogle} />;
  if (phase.name === 'offline') return <OfflineScreen message={phase.message} onRetry={() => setAttempt(a => a + 1)} />;
  if (phase.name === 'setup') {
    const { cloud: cloudLedger, local } = phase;
    return (
      <SetupScreen
        email={user?.email}
        local={local}
        cloud={cloudLedger}
        onUseLocal={() => local && start(cloudLedger, [{ kind: 'replace', ledger: ledgerFromState(local) }])}
        onUseCloud={() => start(cloudLedger, [])}
        onStartFresh={() => start(cloudLedger, [{ kind: 'replace', ledger: emptyLedger() }])}
        onImportFile={async file => {
          try {
            const state = await (cloudLedger
              ? confirmBackup(await readBackupFile(file), '¿Reemplazar los datos de tu cuenta?', 'Se cambiarán por los de este respaldo.', 'Reemplazar')
              : confirmBackup(await readBackupFile(file), '¿Subir este respaldo a tu cuenta?', 'Tus datos quedarán guardados en la nube.', 'Subir'));
            if (state) start(cloudLedger, [{ kind: 'replace', ledger: ledgerFromState(state) }]);
          } catch (err: any) { notify('No se pudo leer el archivo', err.message); }
        }}
        onSignOut={() => signOut()}
      />
    );
  }
  return <MainApp onSignOut={signOut} />;
}

type OpenSheet = { kind: 'registrar' } | { kind: 'movimiento'; tx: Transaction } | { kind: 'pago'; expense?: FixedExpense } | { kind: 'reparto' };

const TABS: Tab[] = ['inicio', 'pagos', 'movimientos', 'mas'];
const tabFromHistory = (): Tab => TABS.find(t => t === window.history.state?.tab) ?? 'inicio';

// Sección visible. Desde cualquier sección, el botón Atrás del celular regresa a Inicio en vez de salir
function useTab(): [Tab, (next: Tab) => void] {
  const [tab, setTab] = useState<Tab>(tabFromHistory);

  useEffect(() => {
    const onPop = () => setTab(tabFromHistory());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  const go = (next: Tab) => {
    const current = tabFromHistory();
    if (next === current) { window.scrollTo(0, 0); return; }
    if (next === 'inicio') { window.history.back(); return; }
    if (current === 'inicio') window.history.pushState({ tab: next }, '');
    else window.history.replaceState({ tab: next }, '');
    setTab(next);
  };
  return [tab, go];
}

function MainApp({ onSignOut }: { onSignOut?: (pendingWrites: boolean) => void }) {
  const store = useStore();
  const { ahorro, personales, negocio, history, fixedExpenses, sync, replaceState, processFixedExpensesForToday } = store;
  const splitConfig = store.splitConfig || INITIAL_STATE.splitConfig!;

  // Incluye splitConfig para que los respaldos lo conserven
  const state: AppState = { ahorro, personales, negocio, history, fixedExpenses, splitConfig: store.splitConfig };

  const [snapshots, setSnapshots] = useState<Snapshot[] | null>(null);
  const [tab, goTo] = useTab();
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const closeSheet = () => setSheet(null);
  const openMovement = (tx: Transaction) => setSheet({ kind: 'movimiento', tx });

  // Los puntos de restauración se guardan solo en este dispositivo
  useEffect(() => {
    DB.loadSnapshots().then(setSnapshots);
  }, []);

  useEffect(() => {
    if (snapshots) DB.saveSnapshots(snapshots);
  }, [snapshots]);

  // Cobra los gastos fijos vencidos al cargar, al cambiar la lista, al volver a la app y cada minuto
  useEffect(() => {
    processFixedExpensesForToday();
    const onVisible = () => { if (document.visibilityState === 'visible') processFixedExpensesForToday(); };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(processFixedExpensesForToday, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [fixedExpenses, processFixedExpensesForToday]);

  // Ofrece deshacer lo recién registrado
  const toastWithUndo = (message: string) => {
    const id = useStore.getState().history[0]?.id;
    showToast(message, id ? {
      label: 'Deshacer',
      run: () => { store.removeTransaction(id); showToast('Movimiento deshecho'); },
    } : undefined);
  };

  // Qué pasa con el pago programado al quitar su cargo
  const removalNote = (tx: Transaction) => {
    if (floatingFromCharge(tx)) return '\n\nEl pago flotante vuelve a tu lista de pagos.';
    const early = earlyPaidBy(tx, useStore.getState().fixedExpenses);
    if (early) return `\n\nVuelve a quedar pendiente para el día ${early.occurrence.date.getDate()}.`;
    return movementOrigin(tx) === 'Fijo' ? '\n\nEse pago no se volverá a cobrar; los siguientes siguen programados.' : '';
  };

  const removeMovement = async (tx: Transaction, title: string, confirmLabel: string, done: string) => {
    const ok = await confirmDialog({
      title,
      message: `${tx.type === 'traspaso' ? movementAccounts(tx) : `${TYPE_LABEL[tx.type]}: ${movementTitle(tx)}`}, ${money(tx.value)}. Se quita del historial y los saldos se corrigen.${removalNote(tx)}`,
      confirmLabel,
      danger: true,
    });
    if (!ok) return;
    store.removeTransaction(tx.id);
    closeSheet();
    showToast(done);
  };

  const undoLast = () => {
    const last = useStore.getState().history[0];
    if (last) removeMovement(last, '¿Deshacer el último movimiento?', 'Deshacer', 'Movimiento deshecho');
  };

  const addMovement = ({ type, value, target, source, description, tags, date }: MovementValues) => {
    if (type === 'traspaso') store.addTransfer(value, source!, expenseAccount(target), description, date);
    else store.addTransaction(value, type, target, description, tags, date);
    closeSheet();
    // De otro día puede no verse en la lista del momento: se dice dónde quedó
    const when = dayValue(new Date(date)) === dayValue(new Date()) ? '' : `, ${shortDate(new Date(date))}`;
    toastWithUndo((type === 'traspaso'
      ? `${money(value)} pasaron de ${ACCOUNTS[source!].label} a ${ACCOUNTS[expenseAccount(target)].label}`
      : `${TYPE_LABEL[type]} de ${money(value)} registrado`) + when);
  };

  const pay = async ({ expense, account, dueDate }: PendingCharge) => {
    const ok = await confirmDialog({
      title: `¿Marcar "${expense.name}" como pagado?`,
      message: `Se descuentan ${money(expense.value)} de ${ACCOUNTS[account].label} hoy.`
        + (dueDate ? ` No se volverá a cobrar el ${shortDate(dueDate)}.` : ''),
      confirmLabel: 'Pagar',
    });
    if (!ok) return;
    store.payFixedExpenseNow(expense.id);
    toastWithUndo(`${expense.name} pagado`);
  };

  const unpay = async (expense: FixedExpense) => {
    const early = earlyPaid(expense, history);
    if (!early) return;
    const ok = await confirmDialog({
      title: `¿Desmarcar el pago de "${expense.name}"?`,
      message: `Regresan ${money(expense.value)} al saldo y vuelve a quedar pendiente para el día ${early.date.getDate()}.`,
      confirmLabel: 'Desmarcar',
    });
    if (ok) store.unpayFixedExpense(expense.id);
  };

  const savePayment = (values: FixedExpenseFields, expense?: FixedExpense) => {
    if (expense) store.editFixedExpense(expense.id, values);
    else store.addFixedExpense(values);
    closeSheet();
    showToast(expense ? 'Cambios guardados' : `${values.name} programado`);
  };

  const deletePayment = async (expense: FixedExpense) => {
    const ok = await confirmDialog({
      title: `¿Eliminar "${expense.name}"?`,
      message: 'Deja de cobrarse. Los cargos ya hechos se quedan en el historial.',
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    store.deleteFixedExpense(expense.id);
    closeSheet();
    showToast(`${expense.name} eliminado`);
  };

  const saveSnapshot = (name: string) => {
    const newSnap: Snapshot = { id: generateId(), name, date: new Date().toISOString(), state: JSON.parse(JSON.stringify(state)) };
    setSnapshots(prev => [newSnap, ...(prev || [])].slice(0, 50));
  };

  const importSnapshot = (snap: Snapshot) => {
    const restored = normalizeState(snap.state, currentSplit());
    if (!restored) { notify('No se puede restaurar', 'El punto de restauración está dañado.'); return; }
    replaceState(restored.state);
    showToast('Datos restaurados');
  };

  const importFile = async (file: File) => {
    try {
      const next = await confirmBackup(await readBackupFile(file), '¿Restaurar este respaldo?', 'Reemplaza todos tus datos actuales por los del archivo.', 'Restaurar');
      if (!next) return;
      replaceState(next);
      showToast('Datos restaurados');
    } catch (err: any) { notify('No se pudo leer el archivo', err.message); }
  };

  const signOut = onSignOut && (async () => {
    // Con cambios sin subir, onSignOut muestra su propio aviso
    if (sync?.pendingWrites || await confirmDialog({
      title: '¿Cerrar sesión?',
      message: 'Tus datos siguen en tu cuenta; los verás al volver a entrar.',
      confirmLabel: 'Cerrar sesión',
    })) onSignOut(!!useStore.getState().sync?.pendingWrites);
  });

  return (
    <>
      <main className="max-w-md mx-auto px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(9.5rem+env(safe-area-inset-bottom))]">
        {tab !== 'mas' && sync?.error && (
          <p role="alert" className="mb-4 p-3 rounded-xl bg-negative/10 border border-negative/30 text-sm text-negative">{sync.error}</p>
        )}
        {tab === 'inicio' && <HomePage state={state} sync={sync} onPay={pay} onShowMovements={() => goTo('movimientos')} onSelect={openMovement} />}
        {tab === 'pagos' && (
          <PaymentsPage
            expenses={fixedExpenses}
            history={history}
            onPay={pay}
            onUnpay={unpay}
            onEdit={expense => setSheet({ kind: 'pago', expense })}
            onNew={() => setSheet({ kind: 'pago' })}
          />
        )}
        {tab === 'movimientos' && <MovementsPage history={history} onUndo={undoLast} onSelect={openMovement} />}
        {tab === 'mas' && (
          <MorePage
            state={state}
            splitConfig={splitConfig}
            snapshots={snapshots || []}
            sync={sync}
            onEditSplit={() => setSheet({ kind: 'reparto' })}
            onSaveSnapshot={saveSnapshot}
            onImportSnapshot={importSnapshot}
            onDeleteSnapshot={id => setSnapshots(prev => (prev || []).filter(s => s.id !== id))}
            onImportFile={importFile}
            onReset={() => { store.resetState(); showToast('Todo quedó en cero'); }}
            onSignOut={signOut}
          />
        )}
      </main>

      <BottomNav tab={tab} onChange={goTo} onAdd={() => setSheet({ kind: 'registrar' })} />

      {sheet?.kind === 'registrar' && (
        <Sheet title="Registrar" onClose={closeSheet}>
          <TransactionForm onSave={addMovement} history={history} balances={state} splitConfig={splitConfig} />
        </Sheet>
      )}
      {sheet?.kind === 'movimiento' && (
        <Sheet title="Editar movimiento" onClose={closeSheet}>
          <TransactionForm
            tx={sheet.tx}
            onSave={values => { store.updateTransaction(sheet.tx.id, values); closeSheet(); showToast('Cambios guardados'); }}
            onDelete={() => removeMovement(sheet.tx, '¿Eliminar este movimiento?', 'Eliminar', 'Movimiento eliminado')}
            history={history}
            balances={state}
            splitConfig={splitConfig}
          />
        </Sheet>
      )}
      {sheet?.kind === 'pago' && (
        <Sheet title={sheet.expense ? 'Editar pago' : 'Programar pago'} onClose={closeSheet}>
          <PaymentForm
            history={history}
            expense={sheet.expense}
            onSave={values => savePayment(values, sheet.expense)}
            onDelete={sheet.expense && (() => deletePayment(sheet.expense!))}
          />
        </Sheet>
      )}
      {sheet?.kind === 'reparto' && (
        <Sheet title="Reparto de ingresos" onClose={closeSheet}>
          <SplitForm value={splitConfig} onSave={config => { store.updateSplitConfig(config); closeSheet(); showToast('Reparto guardado'); }} />
        </Sheet>
      )}
    </>
  );
}
