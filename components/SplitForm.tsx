import React, { useState } from 'react';
import { SplitConfig } from '../types';
import { ACCOUNTS, ACCOUNT_ORDER } from '../format';
import { AccountDot } from './ui';

const GROUPS = [
  { key: 'producto', title: 'Venta de productos' },
  { key: 'servicio', title: 'Servicios' },
] as const;

export const SplitForm: React.FC<{ value: SplitConfig; onSave: (config: SplitConfig) => void }> = ({ value, onSave }) => {
  const [config, setConfig] = useState(value);
  const sum = (key: keyof SplitConfig) => ACCOUNT_ORDER.reduce((acc, a) => acc + config[key][a], 0);
  const valid = GROUPS.every(g => sum(g.key) === 100);

  return (
    <form onSubmit={e => { e.preventDefault(); if (valid) onSave(config); }} className="space-y-6">
      <p className="text-sm text-gray-600 leading-relaxed">
        Qué parte de cada ingreso repartido va a cada cuenta. El cambio aplica a los ingresos nuevos; los ya registrados no se modifican.
      </p>
      {GROUPS.map(({ key, title }) => {
        const total = sum(key);
        return (
          <fieldset key={key}>
            <legend className="text-base font-bold mb-2">{title}</legend>
            <div className="space-y-2">
              {ACCOUNT_ORDER.map(a => (
                <label key={a} className="flex items-center gap-2 text-[15px]">
                  <AccountDot account={a} />
                  <span className="flex-1">{ACCOUNTS[a].label}</span>
                  <input
                    type="number" inputMode="numeric" autoComplete="off" min="0" max="100"
                    value={config[key][a]}
                    onFocus={e => e.target.select()}
                    onChange={e => {
                      const n = Math.max(0, parseInt(e.target.value, 10) || 0);
                      setConfig(prev => ({ ...prev, [key]: { ...prev[key], [a]: n } }));
                    }}
                    className="field num w-20 text-center font-semibold"
                  />
                  <span className="text-gray-600" aria-hidden="true">%</span>
                </label>
              ))}
            </div>
            <p role="status" className={`mt-2 text-sm font-semibold ${total === 100 ? 'text-positive' : 'text-negative'}`}>
              {total === 100 ? 'Suma 100%' : `Suma ${total}%: ${total < 100 ? `faltan ${100 - total}` : `sobran ${total - 100}`} puntos`}
            </p>
          </fieldset>
        );
      })}
      <button type="submit" disabled={!valid} className="btn-primary w-full">Guardar reparto</button>
    </form>
  );
};
