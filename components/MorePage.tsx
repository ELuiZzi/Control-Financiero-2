import React, { useState } from 'react';
import { AppState, Snapshot, SplitConfig } from '../types';
import { SyncStatus } from '../repo';
import { ACCOUNTS, ACCOUNT_ORDER, longDate } from '../format';
import { confirmDialog, showToast } from './feedback';
import { syncText } from './HomePage';
import { PageHeader } from './ui';
import { IconChevronRight, IconDownload, IconTrash, IconUpload } from './Icons';

interface MorePageProps {
  state: AppState;
  splitConfig: SplitConfig;
  snapshots: Snapshot[];
  sync: SyncStatus | null;
  onEditSplit: () => void;
  onSaveSnapshot: (name: string) => void;
  onImportSnapshot: (snapshot: Snapshot) => void;
  onDeleteSnapshot: (id: string) => void;
  onImportFile: (file: File) => void;
  onReset: () => void;
  onSignOut?: () => void;
}

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section>
    <h2 className="text-lg font-bold mb-2">{title}</h2>
    <div className="card p-4">{children}</div>
  </section>
);

const exportBackup = (state: AppState) => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `finanzas_backup_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Copia guardada en Descargas');
};

export const MorePage: React.FC<MorePageProps> = ({
  state, splitConfig, snapshots, sync, onEditSplit, onSaveSnapshot, onImportSnapshot, onDeleteSnapshot, onImportFile, onReset, onSignOut,
}) => {
  const [snapName, setSnapName] = useState('');
  const status = syncText(sync);
  const splitText = (key: keyof SplitConfig) => ACCOUNT_ORDER.map(a => `${ACCOUNTS[a].label} ${splitConfig[key][a]}%`).join(' · ');

  const restore = async (snap: Snapshot) => {
    const ok = await confirmDialog({
      title: `¿Volver a "${snap.name}"?`,
      message: `Tus saldos, historial y pagos quedarán como estaban el ${longDate(new Date(snap.date))}. Lo registrado después se perderá.`,
      confirmLabel: 'Restaurar',
      danger: true,
    });
    if (ok) onImportSnapshot(snap);
  };

  const remove = async (snap: Snapshot) => {
    const ok = await confirmDialog({ title: `¿Eliminar el punto "${snap.name}"?`, message: 'Tus datos actuales no cambian.', confirmLabel: 'Eliminar', danger: true });
    if (ok) onDeleteSnapshot(snap.id);
  };

  const reset = async () => {
    const ok = await confirmDialog({
      title: '¿Borrar todo y empezar de cero?',
      message: 'Se borran saldos, historial y pagos programados. Los puntos de restauración se conservan. Te conviene guardar una copia antes.',
      confirmLabel: 'Borrar todo',
      danger: true,
    });
    if (ok) onReset();
  };

  return (
    <>
      <PageHeader title="Más" />
      <div className="space-y-7">
        {sync && (
          <Section title="Tus datos">
            {status && <p className={`text-[15px] ${status.tone}`}>{status.text}</p>}
            {sync.error && <p className="mt-1 text-sm text-negative">{sync.error}</p>}
            {sync.mode === 'cloud' ? (
              <>
                <p className="mt-1 text-sm text-gray-600 leading-relaxed">
                  Se guardan solos en tu cuenta{sync.email && <> <b className="font-semibold text-gray-900 break-all">{sync.email}</b></>}. Si cambias de celular, solo inicia sesión.
                </p>
                {onSignOut && <button type="button" onClick={onSignOut} className="btn-secondary w-full mt-4">Cerrar sesión en este dispositivo</button>}
              </>
            ) : (
              <p className="mt-1 text-sm text-gray-600 leading-relaxed">Si pierdes el dispositivo se pierden los datos: guarda una copia de vez en cuando.</p>
            )}
          </Section>
        )}

        <section>
          <h2 className="text-lg font-bold mb-2">Reparto de ingresos</h2>
          <button type="button" onClick={onEditSplit} className="card w-full p-4 flex items-center gap-3 text-left">
            <span className="flex-1 min-w-0 space-y-2 text-sm text-gray-600">
              <span className="block"><b className="block text-[15px] font-semibold text-gray-900">Productos</b>{splitText('producto')}</span>
              <span className="block"><b className="block text-[15px] font-semibold text-gray-900">Servicios</b>{splitText('servicio')}</span>
            </span>
            <span className="text-sm font-semibold text-link">Editar</span>
            <IconChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
          </button>
        </section>

        <Section title="Copia de seguridad">
          <p className="text-sm text-gray-600 leading-relaxed mb-4">Un archivo con todos tus datos, en la carpeta Descargas.</p>
          <div className="space-y-2">
            <button type="button" onClick={() => exportBackup(state)} className="btn-primary w-full"><IconDownload className="w-5 h-5" />Guardar copia</button>
            <label className="btn-secondary w-full cursor-pointer focus-within:ring-2 focus-within:ring-link">
              <IconUpload className="w-5 h-5" />Restaurar desde archivo
              <input
                type="file"
                accept="application/json"
                className="sr-only"
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (file) onImportFile(file);
                  e.target.value = ''; // permite volver a elegir el mismo archivo
                }}
              />
            </label>
          </div>
        </Section>

        <Section title="Puntos de restauración">
          <p className="text-sm text-gray-600 leading-relaxed mb-4">Guarda cómo está todo ahora para poder volver. Se quedan solo en este dispositivo.</p>
          <form
            className="flex gap-2"
            onSubmit={e => {
              e.preventDefault();
              if (!snapName.trim()) return;
              onSaveSnapshot(snapName.trim());
              setSnapName('');
              showToast('Punto de restauración guardado');
            }}
          >
            <label htmlFor="snap-name" className="sr-only">Nombre del punto</label>
            <input id="snap-name" type="text" autoComplete="off" value={snapName} onChange={e => setSnapName(e.target.value)} placeholder="Ej. Antes de vacaciones" className="field flex-1 min-w-0" />
            <button type="submit" disabled={!snapName.trim()} className="btn-primary">Guardar</button>
          </form>
          {snapshots.length > 0 && (
            <ul className="mt-3 divide-y divide-gray-100">
              {snapshots.map(snap => (
                <li key={snap.id} className="flex items-center gap-1 py-2">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-medium break-words">{snap.name}</span>
                    <span className="block text-[13px] text-gray-600">{longDate(new Date(snap.date))}</span>
                  </span>
                  <button type="button" onClick={() => restore(snap)} className="min-h-[44px] px-2 text-sm font-semibold text-link">Restaurar</button>
                  <button type="button" onClick={() => remove(snap)} aria-label={`Eliminar ${snap.name}`} className="w-11 h-11 grid place-items-center text-gray-500 hover:text-negative"><IconTrash className="w-5 h-5" /></button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <button type="button" onClick={reset} className="btn-quiet-danger w-full">Borrar todo y empezar de cero</button>
      </div>
    </>
  );
};
