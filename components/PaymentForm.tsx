import React, { useState } from 'react';
import { FixedExpense, TargetType } from '../types';
import { effectiveDueDay, expenseAccount, initialLastPaid, monthKey } from '../finance';
import { ACCOUNTS, ACCOUNT_ORDER, parseAmount } from '../format';
import { AccountDot, closeKeyboardOnCents, Segmented } from './ui';

export interface PaymentValues {
  name: string;
  value: number;
  day: number;
  target: TargetType;
  tags: string[];
  isFloating: boolean;
}

interface PaymentFormProps {
  expense?: FixedExpense; // sin él, se programa uno nuevo
  onSave: (values: PaymentValues) => void;
  onDelete?: () => void;
}

export const PaymentForm: React.FC<PaymentFormProps> = ({ expense, onSave, onDelete }) => {
  const now = new Date();
  const [kind, setKind] = useState<'fijo' | 'flotante'>(expense?.isFloating ? 'flotante' : 'fijo');
  const [name, setName] = useState(expense?.name ?? '');
  const [amount, setAmount] = useState(expense ? String(expense.value) : '');
  const [day, setDay] = useState(expense?.day ?? 0); // 0 = sin elegir
  const [target, setTarget] = useState<TargetType>(expense ? expenseAccount(expense.target) : 'personales');
  const [tags, setTags] = useState(expense?.tags?.join(', ') ?? '');
  const [error, setError] = useState<string | null>(null);

  const isFloating = kind === 'flotante';
  const currentMY = monthKey(now.getFullYear(), now.getMonth());

  // Aviso de cuándo se hará el primer cobro (mismas reglas que al guardar)
  const firstCharge = () => {
    const reschedules = !expense || expense.isFloating || (day !== expense.day && expense.lastPaidMonthYear !== currentMY);
    if (isFloating || !day || !reschedules) return null;
    if (initialLastPaid(day, now) === currentMY) return 'Ese día ya pasó: se cobrará a partir del próximo mes.';
    if (effectiveDueDay(day, now.getFullYear(), now.getMonth()) === now.getDate()) return 'Es hoy: se descontará en cuanto lo guardes.';
    return null;
  };
  const hint = firstCharge();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = parseAmount(amount);
    if (!name.trim()) return setError('Escribe un nombre para el pago.');
    if (!isFinite(value) || value <= 0) return setError('Escribe un monto mayor a 0.');
    if (!isFloating && !day) return setError('Elige el día del mes en que se cobra.');
    onSave({
      name: name.trim(),
      value,
      day: day || 1, // un flotante no usa el día
      target,
      tags: tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean),
      isFloating,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <Segmented<'fijo' | 'flotante'>
          label="Tipo de pago"
          value={kind}
          onChange={setKind}
          options={[{ value: 'fijo', label: 'Fijo mensual' }, { value: 'flotante', label: 'Flotante' }]}
        />
        <p className="mt-2 text-sm text-gray-600">
          {isFloating ? 'Se paga una sola vez, cuando tú lo marques.' : 'Se descuenta solo cada mes en el día que elijas.'}
        </p>
      </div>

      <div>
        <label htmlFor="pay-name" className="label">Nombre</label>
        <input id="pay-name" type="text" value={name} onChange={e => { setName(e.target.value); setError(null); }} placeholder={isFloating ? 'Ej. Silla de oficina' : 'Ej. Internet Lumtech'} className="field" />
      </div>

      <div>
        <div className="flex gap-3">
          <div className="flex-1 min-w-0">
            <label htmlFor="pay-amount" className="label">Monto</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" aria-hidden="true">$</span>
              <input id="pay-amount" type="text" inputMode="decimal" autoComplete="off" value={amount} onChange={e => { closeKeyboardOnCents(e.target, amount); setAmount(e.target.value); setError(null); }} placeholder="0.00" className="field num pl-7" />
            </div>
          </div>
          {!isFloating && (
            <div className="w-28">
              <label htmlFor="pay-day" className="label">Día</label>
              <select id="pay-day" value={day} onChange={e => { setDay(Number(e.target.value)); setError(null); }} className="field">
                <option value={0} disabled>Elige</option>
                {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
              </select>
            </div>
          )}
        </div>
        {hint && <p className="mt-2 text-sm font-medium text-blue-800">{hint}</p>}
      </div>

      <fieldset>
        <legend className="label">¿De dónde sale?</legend>
        <div className="grid grid-cols-3 gap-2">
          {ACCOUNT_ORDER.map(a => (
            <button key={a} type="button" aria-pressed={target === a} onClick={() => setTarget(a)} className={`min-h-[48px] px-2 rounded-xl border text-[15px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${target === a ? `${ACCOUNTS[a].selected} ring-1 ring-current` : 'border-gray-300 bg-white text-gray-800'}`}>
              <AccountDot account={a} />{ACCOUNTS[a].label}
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="pay-tags" className="label">Etiquetas <span className="font-normal text-gray-500">(opcional, separadas por coma)</span></label>
        <input id="pay-tags" type="text" autoCapitalize="none" value={tags} onChange={e => setTags(e.target.value)} placeholder="renta, local" className="field" />
      </div>

      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}

      <div className="space-y-2">
        <button type="submit" disabled={!name || !amount} className="btn-primary w-full">{expense ? 'Guardar cambios' : 'Programar pago'}</button>
        {onDelete && <button type="button" onClick={onDelete} className="btn-quiet-danger w-full">Eliminar pago</button>}
      </div>
    </form>
  );
};
