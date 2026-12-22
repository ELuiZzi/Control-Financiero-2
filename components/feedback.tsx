import React, { useEffect, useRef } from 'react';
import { create } from 'zustand';

// Confirmaciones y avisos dentro de la app, en lugar de las ventanas del navegador

interface DialogOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string | null; // null = solo un botón (aviso)
  danger?: boolean;
}

interface Toast { id: number; message: string; action?: { label: string; run: () => void } }

interface FeedbackState {
  dialogs: (DialogOptions & { id: number; resolve: (ok: boolean) => void })[];
  toast: Toast | null;
}

const useFeedback = create<FeedbackState>(() => ({ dialogs: [], toast: null }));
let nextId = 1;

export const confirmDialog = (options: DialogOptions): Promise<boolean> =>
  new Promise(resolve => {
    useFeedback.setState(s => ({ dialogs: [...s.dialogs, { ...options, id: nextId++, resolve }] }));
  });

export const notify = (title: string, message?: string) =>
  confirmDialog({ title, message, confirmLabel: 'Entendido', cancelLabel: null });

export const showToast = (message: string, action?: Toast['action']) =>
  useFeedback.setState({ toast: { id: nextId++, message, action } });

const TOAST_MS = 6000;

export const FeedbackHost: React.FC = () => {
  const { dialogs, toast } = useFeedback();
  const current = dialogs[0];

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => useFeedback.setState({ toast: null }), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <>
      <div className="fixed inset-x-0 z-40 px-4 pointer-events-none bottom-[calc(5.75rem+env(safe-area-inset-bottom))]" role="status" aria-live="polite">
        {toast && (
          <div key={toast.id} className="toast on-color pointer-events-auto max-w-md mx-auto flex items-center justify-between gap-3 bg-ink text-on-ink rounded-xl pl-4 pr-2 min-h-[52px] shadow-lg">
            <span className="text-sm py-2">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => { useFeedback.setState({ toast: null }); toast.action!.run(); }}
                className="shrink-0 min-h-[44px] px-3 text-sm font-semibold text-sky-300 dark:text-sky-700"
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
      {current && <ConfirmDialog key={current.id} {...current} />}
    </>
  );
};

const ConfirmDialog: React.FC<FeedbackState['dialogs'][number]> = ({ id, title, message, confirmLabel = 'Aceptar', cancelLabel = 'Cancelar', danger, resolve }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const finish = (ok: boolean) => {
    useFeedback.setState(s => ({ dialogs: s.dialogs.filter(d => d.id !== id) }));
    resolve(ok);
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={`dlg-${id}`}
      onCancel={e => { e.preventDefault(); finish(false); }}
      onClose={() => { if (ref.current && !ref.current.open) finish(false); }}
      className="dialog m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl p-5 bg-surface text-gray-900 shadow-2xl"
    >
      <h2 id={`dlg-${id}`} className="text-lg font-bold leading-snug">{title}</h2>
      {message && <p className="mt-2 text-[15px] leading-relaxed text-gray-600 whitespace-pre-line">{message}</p>}
      <div className="mt-5 flex gap-3">
        {cancelLabel && <button type="button" onClick={() => finish(false)} className="btn-secondary flex-1">{cancelLabel}</button>}
        <button type="button" onClick={() => finish(true)} className={`${danger ? 'btn-danger' : 'btn-primary'} flex-1`}>{confirmLabel}</button>
      </div>
    </dialog>
  );
};
