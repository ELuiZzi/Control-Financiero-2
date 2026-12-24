import React, { useEffect, useId, useRef, useState } from 'react';
import { Account } from '../finance';
import { ACCOUNTS } from '../format';
import { IconClose } from './Icons';

// Hoja que sube desde abajo. <dialog> nativo: atrapa el foco y cierra con Esc o el botón Atrás de Android
export const Sheet: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    // Al abrirse el teclado queda menos pantalla: el campo que se está escribiendo se mantiene a la vista
    const keepVisible = () => {
      const field = document.activeElement;
      if (field?.matches('input') && dialog.contains(field)) field.scrollIntoView({ block: 'center' });
    };
    window.addEventListener('resize', keepVisible);
    return () => {
      window.removeEventListener('resize', keepVisible);
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClose={() => { if (ref.current && !ref.current.open) onClose(); }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      className="sheet fixed inset-x-0 bottom-0 top-auto m-0 mx-auto w-full max-w-md max-h-[94dvh] overflow-y-auto overscroll-contain scroll-pt-16 scroll-pb-24 rounded-t-3xl p-0 bg-surface text-gray-900"
    >
      <div className="px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="sticky top-0 z-10 -mx-4 pl-4 pr-2 py-2 short:py-0 bg-surface flex items-center justify-between border-b border-gray-100">
          <h2 id={titleId} className="text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="w-11 h-11 grid place-items-center rounded-full text-gray-500 hover:bg-gray-100">
            <IconClose className="w-5 h-5" />
          </button>
        </div>
        <div className="pt-4">{children}</div>
      </div>
    </dialog>
  );
};

// Evita que el navegador ofrezca lo escrito antes en una lista que tapa la pantalla. Algunos
// ignoran autocomplete="off", así que el campo también cambia de nombre cada vez que se abre.
export const useNoHistory = () => useState(() => ({ autoComplete: 'off', name: `campo-${Date.now()}` }))[0];

const HAS_CENTS = /\.\d{2}$/;

// Al completar los dos decimales de un monto se cierra el teclado. Solo en ese momento: si el
// monto ya los tenía, se puede corregir el resto sin que se cierre a cada tecla
export const closeKeyboardOnCents = (input: HTMLInputElement, previous: string) => {
  if (HAS_CENTS.test(input.value) && !HAS_CENTS.test(previous)) input.blur();
};

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex bg-gray-100 rounded-xl p-1">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 min-h-[44px] rounded-lg text-[15px] font-semibold transition-colors ${value === o.value ? 'bg-raised text-gray-900 shadow-sm' : 'text-gray-600'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const AccountDot: React.FC<{ account: Account }> = ({ account }) => (
  <span className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${ACCOUNTS[account].dot}`} aria-hidden="true" />
);

export const PageHeader: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => (
  <header className="flex items-center justify-between gap-3 min-h-[44px] mb-4">
    <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
    {children}
  </header>
);

export const EmptyState: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => (
  <div className="card px-6 py-8 text-center">
    <p className="font-semibold text-gray-900">{title}</p>
    {children && <div className="mt-1 text-sm text-gray-600 leading-relaxed">{children}</div>}
  </div>
);
