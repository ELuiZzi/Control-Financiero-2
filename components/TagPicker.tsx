import React, { useState } from 'react';
import { Transaction } from '../types';
import { expenseAccount, Account } from '../finance';
import { IconPlus } from './Icons';
import { useNoHistory } from './ui';

const SUGGESTED = 8;
const SYSTEM_TAGS = new Set(['gasto_fijo', 'flotante']); // las pone la app cuando un pago no tiene etiquetas

// Para una cuenta que todavía no usa etiquetas
const STARTERS = {
  ingreso: ['venta', 'reparación', 'servicio'],
  negocio: ['refacciones', 'licencias', 'publicidad', 'herramientas'],
  personales: ['despensa', 'suscripciones', 'transporte', 'mascotas'],
  ahorro: ['salud', 'emergencia'],
};

const clean = (tag: string) => tag.trim().toLowerCase().replace(/\s+/g, ' ');
const plain = (text: string) => clean(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/_/g, ' ');

export const cleanTags = (tags: string[] = []) => [...new Set(tags.map(clean).filter(Boolean))];

// Etiquetas ya usadas en ingresos o en gastos: primero las más usadas con esa cuenta
export const usedTags = (history: Transaction[], type: 'ingreso' | 'gasto', account?: Account): string[] => {
  const uses = new Map<string, { here: number; total: number }>();
  history.forEach(t => {
    if (t.type !== type) return;
    const here = type === 'gasto' && expenseAccount(t.target) === account ? 1 : 0;
    cleanTags(t.tags).forEach(tag => {
      if (SYSTEM_TAGS.has(tag)) return;
      const u = uses.get(tag) ?? { here: 0, total: 0 };
      uses.set(tag, { here: u.here + here, total: u.total + 1 });
    });
  });
  return uses.size > 0
    ? [...uses.entries()].sort(([, a], [, b]) => b.here - a.here || b.total - a.total).map(([tag]) => tag)
    : STARTERS[type === 'ingreso' ? 'ingreso' : account ?? 'personales'];
};

// Agrega lo escrito ("costco, tame impala"). Si ya existe con otro acento, se usa la que ya existe
export const addTags = (selected: string[], text: string, known: string[]) =>
  cleanTags([...selected, ...text.split(',').map(t => [...selected, ...known].find(k => plain(k) === plain(t)) ?? t)]);

interface TagPickerProps {
  known: string[]; // de la más a la menos usada
  selected: string[];
  onChange: (tags: string[]) => void;
  draft: string; // lo que se está escribiendo; el formulario lo incluye al guardar aunque no se toque "Agregar"
  onDraft: (text: string) => void;
}

export const TagPicker: React.FC<TagPickerProps> = ({ known, selected, onChange, draft, onDraft }) => {
  const [writing, setWriting] = useState(false);
  const [initial] = useState(selected); // las que ya traía se siguen viendo aunque se quiten
  const noHistory = useNoHistory();

  // Al escribir se buscan entre todas las usadas
  const typed = plain(draft);
  const matches = typed ? known.filter(tag => plain(tag).includes(typed)) : known;
  const chips = [...new Set([...initial, ...selected, ...matches.slice(0, SUGGESTED)])];

  const toggle = (tag: string) => {
    onChange(selected.includes(tag) ? selected.filter(t => t !== tag) : [...selected, tag]);
    onDraft('');
  };

  const add = () => {
    onChange(addTags(selected, draft, known));
    onDraft('');
    setWriting(false);
  };

  return (
    <fieldset className="min-w-0">
      <legend className="label">Etiquetas <span className="font-normal text-gray-500">(opcional)</span></legend>
      {writing && (
        <div className="flex gap-2 mb-3">
          <input
            {...noHistory}
            type="text"
            autoFocus
            autoCapitalize="none"
            enterKeyHint="done"
            aria-label="Nueva etiqueta"
            maxLength={60}
            value={draft}
            onChange={e => onDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
            placeholder="Ej. despensa"
            className="field flex-1 min-w-0"
          />
          <button type="button" onClick={add} className="btn-secondary shrink-0">{draft.trim() ? 'Agregar' : 'Cerrar'}</button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {chips.map(tag => (
          <button
            key={tag}
            type="button"
            aria-pressed={selected.includes(tag)}
            onClick={() => toggle(tag)}
            className={`min-h-[40px] max-w-full px-3 rounded-full text-sm font-medium border [overflow-wrap:anywhere] transition-colors ${selected.includes(tag) ? 'bg-ink text-on-ink border-ink' : 'bg-surface text-gray-700 border-gray-300'}`}
          >
            {tag.replace(/_/g, ' ')}
          </button>
        ))}
        {!writing && (
          <button type="button" onClick={() => setWriting(true)} className="min-h-[40px] pl-2 pr-3 rounded-full text-sm font-semibold text-link border border-dashed border-gray-400 flex items-center gap-1">
            <IconPlus className="w-4 h-4" /> Nueva
          </button>
        )}
      </div>
    </fieldset>
  );
};
