import React, { useState, useMemo } from 'react';
import { Balances, SplitConfig, TargetType, Transaction } from '../types';
import { Account, expenseAccount, isSplitTarget, movementDelta, MovementFields, roundMoney } from '../finance';
import { ACCOUNTS, ACCOUNT_ORDER, dayValue, money, movementDate, parseAmount, time } from '../format';
import { chargePrefix } from './MovementRow';
import { AccountDot, closeKeyboardOnCents, Segmented, useNoHistory } from './ui';

export type MovementValues = MovementFields & { description: string; tags: string[]; date: string };

interface TransactionFormProps {
  tx?: Transaction; // movimiento a corregir; sin él, se registra uno nuevo
  onSave: (values: MovementValues) => void;
  onDelete?: () => void;
  history: Transaction[];
  balances: Balances;
  splitConfig: SplitConfig;
}

const SPLITS = [
  { target: 'auto_producto', label: 'Repartir producto' },
  { target: 'auto_servicio', label: 'Repartir servicio' },
] as const;

const DEFAULT_NOTE = 'Movimiento Operativo';

// Palabras que no sirven como etiqueta sugerida
const STOP_WORDS = new Set(['con', 'del', 'los', 'las', 'por', 'que', 'una', 'para', 'mas', 'movimiento', 'operativo', 'compra', 'pago', 'el', 'la', 'de', 'un', 'fijo', 'flotante', 'ejecutado', 'adelantado', 'atrasado', 'gasto_fijo']);

const initialNote = (tx: Transaction | undefined, prefix: string) => {
  const note = tx?.description?.slice(prefix.length) ?? '';
  return note === DEFAULT_NOTE ? '' : note;
};

export const TransactionForm: React.FC<TransactionFormProps> = ({ tx, onSave, onDelete, history, balances, splitConfig }) => {
  const noHistory = useNoHistory();
  const prefix = tx ? chargePrefix(tx) : ''; // cargo de un pago programado: siempre es un gasto
  const [amount, setAmount] = useState(tx ? String(tx.value) : '');
  const [type, setType] = useState<Transaction['type']>(tx?.type ?? 'ingreso');
  const [target, setTarget] = useState<TargetType>(!tx || tx.target === 'auto' ? 'auto_producto' : tx.target);
  const [transfer, setTransfer] = useState<{ from: Account; to: Account }>(
    tx?.type === 'traspaso' ? { from: tx.source!, to: expenseAccount(tx.target) } : { from: 'negocio', to: 'personales' });
  const [description, setDescription] = useState(initialNote(tx, prefix));
  const [selectedTags, setSelectedTags] = useState<string[]>(tx?.tags ?? []);
  const [day, setDay] = useState(dayValue(tx ? new Date(tx.date) : new Date()));
  const [error, setError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);

  // Etiquetas sugeridas: las que ya tiene y las más usadas en movimientos del mismo tipo y cuenta
  const quickTags = useMemo(() => {
    const freq = new Map<string, number>();
    const count = (word: string) => freq.set(word, (freq.get(word) || 0) + 1);

    history.forEach(t => {
      if (t.type !== type || t.target !== target) return;
      t.tags?.filter(tag => !STOP_WORDS.has(tag)).forEach(count);
      t.description?.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/g, ' ').split(' ')
        .filter(word => word.length >= 3 && !STOP_WORDS.has(word))
        .forEach(count);
    });

    const learned = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([word]) => word);
    const defaults = type === 'ingreso' ? ['venta', 'reparacion', 'servicio'] :
                     target === 'negocio' ? ['refacciones', 'licencias', 'ads', 'herramientas'] :
                     target === 'personales' ? ['dieta', 'suscripciones', 'transporte', 'mascotas'] :
                     ['gym', 'emergencia'];
    return Array.from(new Set([...(tx?.tags ?? []), ...[...new Set([...learned, ...defaults])].slice(0, 6)]));
  }, [type, target, history, tx]);

  const now = new Date();
  const today = dayValue(now);
  const yesterday = dayValue(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

  const value = roundMoney(parseAmount(amount));
  const isValid = isFinite(value) && value > 0;
  const fields: MovementFields = type === 'traspaso'
    ? { type, value, target: transfer.to, source: transfer.from }
    : { type, value, target };

  // Efecto de lo escrito, con el mismo cálculo que se usa al guardar
  const delta = movementDelta({ ...fields, value: isValid ? value : 0 }, splitConfig, tx);
  const isSplit = type === 'ingreso' && isSplitTarget(target);
  const changes = isValid
    ? ACCOUNT_ORDER
        .map(account => ({ account, after: roundMoney(balances[account] - (tx?.applied?.[account] ?? 0) + delta[account]) }))
        .filter(({ account, after }) => after !== balances[account] && (tx || !isSplit))
    : [];

  const changeType = (next: Transaction['type']) => {
    if (next === type) return;
    setType(next);
    setTarget(next === 'ingreso' ? 'auto_producto' : 'personales');
    if (!tx) setSelectedTags([]);
  };

  const changeTarget = (next: TargetType) => {
    setTarget(next);
    if (!tx) setSelectedTags([]);
  };

  // Elegir la misma cuenta en ambos lados las intercambia
  const changeTransfer = (side: 'from' | 'to', next: Account) =>
    setTransfer(prev => {
      const other = side === 'from' ? 'to' : 'from';
      return { ...prev, [side]: next, ...(prev[other] === next && { [other]: prev[side] }) };
    });

  const toggleTag = (tag: string) =>
    setSelectedTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) {
      setError('Escribe un monto mayor a 0. Si es una salida de dinero, elige "Gasto".');
      return;
    }
    if (!day || day < '2000-01-01') { setDateError('Elige una fecha.'); return; }
    if (day > today) { setDateError('La fecha no puede ser después de hoy.'); return; }
    const isTransfer = type === 'traspaso';
    const note = description.trim() || (isTransfer ? '' : selectedTags.join(', ') || DEFAULT_NOTE);
    onSave({ ...fields, description: prefix + note, tags: isTransfer ? [] : selectedTags, date: movementDate(day, tx?.date) });
  };

  const optionClass = (selected: boolean, selectedClass: string) =>
    `min-h-[56px] px-3 max-[359px]:px-2 py-2 rounded-xl border text-left transition-colors ${selected ? `${selectedClass} ring-1 ring-current` : 'border-gray-300 bg-surface text-gray-800'}`;

  const accountButtons = (selected: TargetType, onSelect: (a: Account) => void) => (
    <div className="grid grid-cols-3 gap-2">
      {ACCOUNT_ORDER.map(a => (
        <button key={a} type="button" aria-pressed={selected === a} onClick={() => onSelect(a)} className={optionClass(selected === a, ACCOUNTS[a].selected)}>
          <span className="flex items-center gap-1.5 text-[15px] font-semibold"><AccountDot account={a} />{ACCOUNTS[a].label}</span>
          <span className="num block text-xs text-gray-600 mt-0.5 truncate">{money(balances[a])}</span>
        </button>
      ))}
    </div>
  );

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {!prefix && (
        <Segmented
          label="Tipo de movimiento"
          value={type}
          onChange={changeType}
          options={[{ value: 'ingreso', label: 'Ingreso' }, { value: 'gasto', label: 'Gasto' }, { value: 'traspaso', label: 'Traspaso' }]}
        />
      )}

      <div>
        <label htmlFor="tx-amount" className="label">Monto</label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-semibold text-gray-500" aria-hidden="true">$</span>
          <input
            id="tx-amount"
            data-autofocus={tx ? undefined : true}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={e => { closeKeyboardOnCents(e.target, amount); setAmount(e.target.value); setError(null); }}
            placeholder="0.00"
            aria-invalid={!!error}
            aria-describedby={error ? 'tx-error' : undefined}
            className="field num pl-10 py-3 text-4xl font-bold tracking-tight placeholder:text-gray-300"
          />
        </div>
        {error && <p id="tx-error" role="alert" className="text-sm font-medium text-negative mt-2">{error}</p>}
      </div>

      <div className="space-y-4">
        {type === 'traspaso' ? (
          <>
            <fieldset>
              <legend className="label">Sale de</legend>
              {accountButtons(transfer.from, a => changeTransfer('from', a))}
            </fieldset>
            <fieldset>
              <legend className="label">Entra a</legend>
              {accountButtons(transfer.to, a => changeTransfer('to', a))}
            </fieldset>
          </>
        ) : (
          <fieldset>
            <legend className="label">{type === 'ingreso' ? '¿A dónde entra?' : '¿De dónde sale?'}</legend>
            {type === 'ingreso' && (
              <div className="grid grid-cols-2 gap-2 mb-2">
                {SPLITS.map(s => (
                  <button key={s.target} type="button" aria-pressed={target === s.target} onClick={() => changeTarget(s.target)} className={optionClass(target === s.target, 'border-ink bg-gray-50 text-gray-900')}>
                    <span className="block text-[15px] font-semibold">{s.label}</span>
                    <span className="block text-xs text-gray-600 mt-0.5">Entre las tres cuentas</span>
                  </button>
                ))}
              </div>
            )}
            {accountButtons(target, changeTarget)}
            {isSplit && (
              <dl className="mt-3 rounded-xl bg-gray-50 px-3 py-2 text-sm">
                {ACCOUNT_ORDER.map(a => {
                  const configured = splitConfig[target === 'auto_servicio' ? 'servicio' : 'producto'][a];
                  const percent = tx && isValid ? Math.round((delta[a] / value) * 100) : configured;
                  return (
                    <div key={a} className="flex items-center gap-2 py-1">
                      <AccountDot account={a} />
                      <dt className="flex-1 text-gray-700">{ACCOUNTS[a].label} · {percent}%</dt>
                      <dd className="num font-semibold">{money(delta[a])}</dd>
                    </div>
                  );
                })}
              </dl>
            )}
          </fieldset>
        )}
        {changes.length > 0 && (
          <div className="space-y-1">
            {changes.map(({ account, after }) => (
              <p key={account} className={`text-sm ${after < 0 ? 'font-semibold text-negative' : 'text-gray-600'}`}>
                {ACCOUNTS[account].label} quedará en <span className="num">{money(after)}</span>
              </p>
            ))}
          </div>
        )}
      </div>

      <fieldset>
        <legend className="label">Fecha{tx && <span className="font-normal text-gray-500"> ({time(new Date(tx.date))})</span>}</legend>
        <div className="flex gap-2">
          {[{ label: 'Hoy', date: today }, { label: 'Ayer', date: yesterday }].map(o => (
            <button
              key={o.label}
              type="button"
              aria-pressed={day === o.date}
              onClick={() => { setDay(o.date); setDateError(null); }}
              className={`shrink-0 min-h-[48px] px-4 max-[359px]:px-3 rounded-xl border text-[15px] font-semibold transition-colors ${day === o.date ? 'bg-ink text-on-ink border-ink' : 'bg-surface text-gray-800 border-gray-300'}`}
            >
              {o.label}
            </button>
          ))}
          <input
            type="date"
            aria-label="Otra fecha"
            value={day}
            max={today}
            onChange={e => { setDay(e.target.value); setDateError(null); }}
            className="field flex-1 min-w-0 appearance-none"
          />
        </div>
        {dateError && <p role="alert" className="text-sm font-medium text-negative mt-2">{dateError}</p>}
      </fieldset>

      <div>
        <label htmlFor="tx-note" className="label">Nota <span className="font-normal text-gray-500">(opcional)</span></label>
        <input id="tx-note" type="text" {...noHistory} value={description} onChange={e => setDescription(e.target.value)} placeholder="Ej. Mantenimiento" className="field" />
      </div>

      {type !== 'traspaso' && (
        <fieldset>
          <legend className="label">Etiquetas <span className="font-normal text-gray-500">(opcional)</span></legend>
          <div className="flex flex-wrap gap-2">
            {quickTags.map(tag => (
              <button
                key={tag}
                type="button"
                aria-pressed={selectedTags.includes(tag)}
                onClick={() => toggleTag(tag)}
                className={`min-h-[40px] px-3 rounded-full text-sm font-medium border transition-colors ${selectedTags.includes(tag) ? 'bg-ink text-on-ink border-ink' : 'bg-surface text-gray-700 border-gray-300'}`}
              >
                {tag.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {onDelete && <button type="button" onClick={onDelete} className="btn-quiet-danger w-full">Eliminar movimiento</button>}

      <div className="sticky bottom-0 -mx-4 px-4 py-3 short:py-2 bg-surface border-t border-gray-100">
        <button type="submit" disabled={!amount} className="btn-primary w-full">
          {tx ? 'Guardar cambios' : type === 'traspaso' ? 'Pasar dinero' : type === 'ingreso' ? 'Registrar ingreso' : 'Registrar gasto'}
        </button>
      </div>
    </form>
  );
};
