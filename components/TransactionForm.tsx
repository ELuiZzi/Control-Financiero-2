import React, { useState, useMemo } from 'react';
import { Balances, SplitConfig, TargetType, Transaction, TransactionType } from '../types';
import { Account, expenseAccount, roundMoney, splitAmount } from '../finance';
import { ACCOUNTS, ACCOUNT_ORDER, money, parseAmount } from '../format';
import { AccountDot, closeKeyboardOnCents, Segmented } from './ui';

interface TransactionFormProps {
  onAdd: (amount: number, type: TransactionType, target: TargetType, description: string, tags: string[]) => void;
  onTransfer: (amount: number, from: Account, to: Account, description: string) => void;
  history: Transaction[];
  balances: Balances;
  splitConfig: SplitConfig;
}

const SPLITS = [
  { target: 'auto_producto', key: 'producto', label: 'Repartir producto' },
  { target: 'auto_servicio', key: 'servicio', label: 'Repartir servicio' },
] as const;

// Palabras que no sirven como etiqueta sugerida
const STOP_WORDS = new Set(['con', 'del', 'los', 'las', 'por', 'que', 'una', 'para', 'mas', 'movimiento', 'operativo', 'compra', 'pago', 'el', 'la', 'de', 'un', 'fijo', 'flotante', 'ejecutado', 'adelantado', 'atrasado', 'gasto_fijo']);

export const TransactionForm: React.FC<TransactionFormProps> = ({ onAdd, onTransfer, history, balances, splitConfig }) => {
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<Transaction['type']>('ingreso');
  const [target, setTarget] = useState<TargetType>('auto_producto');
  const [transfer, setTransfer] = useState<{ from: Account; to: Account }>({ from: 'negocio', to: 'personales' });
  const [description, setDescription] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Etiquetas sugeridas: las más usadas en movimientos del mismo tipo y cuenta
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
    return Array.from(new Set([...learned, ...defaults])).slice(0, 6);
  }, [type, target, history]);

  const value = parseAmount(amount);
  const isValid = isFinite(value) && value > 0;

  const split = SPLITS.find(s => s.target === target);
  const parts = split && splitAmount(isValid ? value : 0, splitConfig[split.key]);
  const account = expenseAccount(target);

  const changeType = (next: Transaction['type']) => {
    if (next === type) return;
    setType(next);
    setTarget(next === 'ingreso' ? 'auto_producto' : 'personales');
    setSelectedTags([]);
  };

  const changeTarget = (next: TargetType) => {
    setTarget(next);
    setSelectedTags([]);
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
    if (type === 'traspaso') { onTransfer(value, transfer.from, transfer.to, description); return; }
    onAdd(value, type, target, description.trim() || selectedTags.join(', ') || 'Movimiento Operativo', selectedTags);
  };

  const optionClass = (selected: boolean, selectedClass: string) =>
    `min-h-[56px] px-3 max-[359px]:px-2 py-2 rounded-xl border text-left transition-colors ${selected ? `${selectedClass} ring-1 ring-current` : 'border-gray-300 bg-white text-gray-800'}`;

  const accountButtons = (selected: TargetType, onSelect: (a: Account) => void) => ACCOUNT_ORDER.map(a => (
    <button key={a} type="button" aria-pressed={selected === a} onClick={() => onSelect(a)} className={optionClass(selected === a, ACCOUNTS[a].selected)}>
      <span className="flex items-center gap-1.5 text-[15px] font-semibold"><AccountDot account={a} />{ACCOUNTS[a].label}</span>
      <span className="num block text-xs text-gray-600 mt-0.5 truncate">{money(balances[a])}</span>
    </button>
  ));

  // Saldo de una cuenta después de sumarle (o restarle) el monto
  const balanceAfter = (a: Account, change: number) => {
    const after = roundMoney(balances[a] + change);
    return (
      <p className={`text-sm ${after < 0 ? 'font-semibold text-red-700' : 'text-gray-600'}`}>
        {ACCOUNTS[a].label} quedará en <span className="num">{money(after)}</span>
      </p>
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <Segmented
        label="Tipo de movimiento"
        value={type}
        onChange={changeType}
        options={[{ value: 'ingreso', label: 'Ingreso' }, { value: 'gasto', label: 'Gasto' }, { value: 'traspaso', label: 'Traspaso' }]}
      />

      <div>
        <label htmlFor="tx-amount" className="label">Monto</label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-semibold text-gray-500" aria-hidden="true">$</span>
          <input
            id="tx-amount"
            data-autofocus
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
        {error && <p id="tx-error" role="alert" className="text-sm font-medium text-red-700 mt-2">{error}</p>}
      </div>

      {type === 'traspaso' ? (
        <div className="space-y-4">
          <fieldset>
            <legend className="label">Sale de</legend>
            <div className="grid grid-cols-3 gap-2">{accountButtons(transfer.from, a => changeTransfer('from', a))}</div>
          </fieldset>
          <fieldset>
            <legend className="label">Entra a</legend>
            <div className="grid grid-cols-3 gap-2">{accountButtons(transfer.to, a => changeTransfer('to', a))}</div>
          </fieldset>
          {isValid && <div className="space-y-1">{balanceAfter(transfer.from, -value)}{balanceAfter(transfer.to, value)}</div>}
        </div>
      ) : (
      <fieldset>
        <legend className="label">{type === 'ingreso' ? '¿A dónde entra?' : '¿De dónde sale?'}</legend>
        {type === 'ingreso' && (
          <div className="grid grid-cols-2 gap-2 mb-2">
            {SPLITS.map(s => (
              <button key={s.target} type="button" aria-pressed={target === s.target} onClick={() => changeTarget(s.target)} className={optionClass(target === s.target, 'border-gray-900 bg-gray-50 text-gray-900')}>
                <span className="block text-[15px] font-semibold">{s.label}</span>
                <span className="block text-xs text-gray-600 mt-0.5">Entre las tres cuentas</span>
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">{accountButtons(target, changeTarget)}</div>

        {split && parts && (
          <dl className="mt-3 rounded-xl bg-gray-50 px-3 py-2 text-sm">
            {ACCOUNT_ORDER.map(a => (
              <div key={a} className="flex items-center gap-2 py-1">
                <AccountDot account={a} />
                <dt className="flex-1 text-gray-700">{ACCOUNTS[a].label} · {splitConfig[split.key][a]}%</dt>
                <dd className="num font-semibold">{money(parts[a])}</dd>
              </div>
            ))}
          </dl>
        )}
        {type === 'gasto' && isValid && <div className="mt-3">{balanceAfter(account, -value)}</div>}
      </fieldset>
      )}

      <div>
        <label htmlFor="tx-note" className="label">Nota <span className="font-normal text-gray-500">(opcional)</span></label>
        <input id="tx-note" type="text" value={description} onChange={e => setDescription(e.target.value)} placeholder="Ej. Mantenimiento" className="field" />
      </div>

      {type !== 'traspaso' && <fieldset>
        <legend className="label">Etiquetas <span className="font-normal text-gray-500">(opcional)</span></legend>
        <div className="flex flex-wrap gap-2">
          {quickTags.map(tag => (
            <button
              key={tag}
              type="button"
              aria-pressed={selectedTags.includes(tag)}
              onClick={() => toggleTag(tag)}
              className={`min-h-[40px] px-3 rounded-full text-sm font-medium border transition-colors ${selectedTags.includes(tag) ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-300'}`}
            >
              {tag}
            </button>
          ))}
        </div>
      </fieldset>}

      <div className="sticky bottom-0 -mx-4 px-4 py-3 bg-white border-t border-gray-100">
        <button type="submit" disabled={!amount} className="btn-primary w-full">
          {type === 'traspaso' ? 'Pasar dinero' : type === 'ingreso' ? 'Registrar ingreso' : 'Registrar gasto'}
        </button>
      </div>
    </form>
  );
};
