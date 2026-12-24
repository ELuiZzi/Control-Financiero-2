import React, { useState } from 'react';
import { FixedExpense, Frequency, TargetType } from '../types';
import { expenseAccount, FREQUENCY_MONTHS, frequencyOf, lastPaidOnSave, nextOccurrence, Schedule } from '../finance';
import { FixedExpenseFields } from '../store';
import { ACCOUNTS, ACCOUNT_ORDER, daysBetween, longDate, MONTHS, parseAmount } from '../format';
import { AccountDot, closeKeyboardOnCents, Segmented, useNoHistory } from './ui';

const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: 'quincenal', label: 'Cada quincena' },
  { value: 'mensual', label: 'Cada mes' },
  { value: 'bimestral', label: 'Cada 2 meses' },
  { value: 'trimestral', label: 'Cada 3 meses' },
  { value: 'semestral', label: 'Cada 6 meses' },
  { value: 'anual', label: 'Cada año' },
];

// Meses del año en que toca, según el primero: "Ene, mar, may, jul, sep, nov"
const monthsFrom = (start: number, every: number) => {
  if (every === 12) return MONTHS[start];
  const names = MONTHS.filter((_, m) => m % every === start).map(m => (every === 6 ? m : m.slice(0, 3)).toLowerCase());
  const text = every === 6 ? names.join(' y ') : names.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const NONE = -1; // sin elegir

interface PaymentFormProps {
  expense?: FixedExpense; // sin él, se programa uno nuevo
  onSave: (values: FixedExpenseFields) => void;
  onDelete?: () => void;
}

export const PaymentForm: React.FC<PaymentFormProps> = ({ expense, onSave, onDelete }) => {
  const noHistory = useNoHistory();
  const now = new Date();
  const [kind, setKind] = useState<'fijo' | 'flotante'>(expense?.isFloating ? 'flotante' : 'fijo');
  const [name, setName] = useState(expense?.name ?? '');
  const [amount, setAmount] = useState(expense ? String(expense.value) : '');
  const [frequency, setFrequency] = useState<Frequency>(expense ? frequencyOf(expense) : 'mensual');
  const [day, setDay] = useState(expense && !expense.isFloating ? expense.day : NONE);
  const [day2, setDay2] = useState(expense?.day2 ?? NONE);
  const [startMonth, setStartMonth] = useState(expense?.startMonth ?? NONE);
  const [target, setTarget] = useState<TargetType>(expense ? expenseAccount(expense.target) : 'personales');
  const [tags, setTags] = useState(expense?.tags?.join(', ') ?? '');
  const [error, setError] = useState<string | null>(null);

  const isFloating = kind === 'flotante';
  const every = FREQUENCY_MONTHS[frequency];
  const isBiweekly = frequency === 'quincenal';

  const changeFrequency = (next: Frequency) => {
    setFrequency(next);
    setStartMonth(NONE); // los meses que tocan son distintos en cada caso
    if (next === 'quincenal') { setDay(15); setDay2(31); } // las quincenas de siempre: 15 y último día
    else if (isBiweekly) setDay(NONE);
    setError(null);
  };

  // Calendario elegido, o null si falta algo
  const schedule: Schedule | null = day === NONE || (isBiweekly && day2 === NONE) || (every > 1 && startMonth === NONE) ? null : {
    // Un mensual se guarda igual que siempre, sin datos extra
    day: isBiweekly ? Math.min(day, day2) : day,
    ...(frequency !== 'mensual' && { frequency }),
    ...(isBiweekly && { day2: Math.max(day, day2) }),
    ...(every > 1 && { startMonth }),
  };

  // Aviso de cuándo se hará el siguiente cobro (mismas reglas que al guardar)
  const nextCharge = () => {
    if (isFloating || !schedule || (isBiweekly && day === day2)) return null;
    const next = nextOccurrence({ ...schedule, lastPaidMonthYear: lastPaidOnSave(schedule, expense, now) } as FixedExpense, now)?.date;
    if (!next) return null;
    return daysBetween(now, next) === 0 ? 'Es hoy: se descontará en cuanto lo guardes.' : `Próximo cobro: ${longDate(next)}.`;
  };
  const hint = nextCharge();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = parseAmount(amount);
    if (!name.trim()) return setError('Escribe un nombre para el pago.');
    if (!isFinite(value) || value <= 0) return setError('Escribe un monto mayor a 0.');
    if (!isFloating && every > 1 && startMonth === NONE) return setError(every === 12 ? 'Elige el mes en que se cobra.' : 'Elige los meses en que se cobra.');
    if (!isFloating && !schedule) return setError('Elige el día del mes en que se cobra.');
    if (!isFloating && isBiweekly && day === day2) return setError('Elige dos días distintos.');
    onSave({
      name: name.trim(),
      value,
      ...(isFloating ? { day: 1 } : schedule!), // un flotante no usa el día
      target,
      tags: tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean),
      isFloating,
    });
  };

  const daySelect = (id: string, label: string, value: number, onChange: (day: number) => void, wide = false) => (
    <div className={wide ? 'flex-1 min-w-0' : 'w-28'}>
      <label htmlFor={id} className="label">{label}</label>
      <select id={id} value={value} onChange={e => { onChange(Number(e.target.value)); setError(null); }} className="field">
        <option value={NONE} disabled>Elige</option>
        {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{isBiweekly && i === 30 ? 'Último' : i + 1}</option>)}
      </select>
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <Segmented<'fijo' | 'flotante'>
          label="Tipo de pago"
          value={kind}
          onChange={setKind}
          options={[{ value: 'fijo', label: 'Fijo' }, { value: 'flotante', label: 'Flotante' }]}
        />
        <p className="mt-2 text-sm text-gray-600">
          {isFloating ? 'Se paga una sola vez, cuando tú lo marques.' : 'Se descuenta solo en las fechas que elijas.'}
        </p>
      </div>

      <div>
        <label htmlFor="pay-name" className="label">Nombre</label>
        <input id="pay-name" type="text" {...noHistory} value={name} onChange={e => { setName(e.target.value); setError(null); }} placeholder={isFloating ? 'Ej. Silla de oficina' : 'Ej. Internet Lumtech'} className="field" />
      </div>

      <div>
        <label htmlFor="pay-amount" className="label">Monto{!isFloating && frequency !== 'mensual' && <span className="font-normal text-gray-500"> (de cada cobro)</span>}</label>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" aria-hidden="true">$</span>
          <input id="pay-amount" type="text" inputMode="decimal" autoComplete="off" value={amount} onChange={e => { closeKeyboardOnCents(e.target, amount); setAmount(e.target.value); setError(null); }} placeholder="0.00" className="field num pl-7" />
        </div>
      </div>

      {!isFloating && (
        <div>
          <div className="flex gap-3">
            <div className="flex-1 min-w-0">
              <label htmlFor="pay-frequency" className="label">¿Cada cuándo?</label>
              <select id="pay-frequency" value={frequency} onChange={e => changeFrequency(e.target.value as Frequency)} className="field">
                {FREQUENCIES.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
              </select>
            </div>
            {!isBiweekly && daySelect('pay-day', 'Día', day, setDay)}
          </div>
          {isBiweekly && (
            <div className="flex gap-3 mt-3">
              {daySelect('pay-day', 'Primer día', day, setDay, true)}
              {daySelect('pay-day2', 'Segundo día', day2, setDay2, true)}
            </div>
          )}
          {every > 1 && (
            <div className="mt-3">
              <label htmlFor="pay-month" className="label">{every === 12 ? 'Mes' : 'Meses en que toca'}</label>
              <select id="pay-month" value={startMonth} onChange={e => { setStartMonth(Number(e.target.value)); setError(null); }} className="field">
                <option value={NONE} disabled>Elige</option>
                {Array.from({ length: every }, (_, m) => <option key={m} value={m}>{monthsFrom(m, every)}</option>)}
              </select>
            </div>
          )}
          {hint && <p className="mt-2 text-sm font-medium text-link">{hint}</p>}
        </div>
      )}

      <fieldset>
        <legend className="label">¿De dónde sale?</legend>
        <div className="grid grid-cols-3 gap-2">
          {ACCOUNT_ORDER.map(a => (
            <button key={a} type="button" aria-pressed={target === a} onClick={() => setTarget(a)} className={`min-h-[48px] px-2 rounded-xl border text-[15px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${target === a ? `${ACCOUNTS[a].selected} ring-1 ring-current` : 'border-gray-300 bg-surface text-gray-800'}`}>
              <AccountDot account={a} />{ACCOUNTS[a].label}
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="pay-tags" className="label">Etiquetas <span className="font-normal text-gray-500">(opcional, separadas por coma)</span></label>
        <input id="pay-tags" type="text" {...noHistory} name={`${noHistory.name}-etiquetas`} autoCapitalize="none" value={tags} onChange={e => setTags(e.target.value)} placeholder="renta, local" className="field" />
      </div>

      {error && <p role="alert" className="text-sm font-medium text-negative">{error}</p>}

      <div className="space-y-2">
        <button type="submit" disabled={!name || !amount} className="btn-primary w-full">{expense ? 'Guardar cambios' : 'Programar pago'}</button>
        {onDelete && <button type="button" onClick={onDelete} className="btn-quiet-danger w-full">Eliminar pago</button>}
      </div>
    </form>
  );
};
