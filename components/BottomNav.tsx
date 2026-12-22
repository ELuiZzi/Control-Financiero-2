import React from 'react';
import { IconCalendar, IconHome, IconList, IconMore, IconPlus } from './Icons';

export type Tab = 'inicio' | 'pagos' | 'movimientos' | 'mas';

const TABS: { tab: Tab; label: string; Icon: (props: { className?: string }) => React.ReactElement }[] = [
  { tab: 'inicio', label: 'Inicio', Icon: IconHome },
  { tab: 'pagos', label: 'Pagos', Icon: IconCalendar },
  { tab: 'movimientos', label: 'Movimientos', Icon: IconList },
  { tab: 'mas', label: 'Más', Icon: IconMore },
];

export const BottomNav: React.FC<{ tab: Tab; onChange: (tab: Tab) => void; onAdd: () => void }> = ({ tab, onChange, onAdd }) => {
  const item = ({ tab: t, label, Icon }: (typeof TABS)[number]) => (
    <button key={t} type="button" onClick={() => onChange(t)} aria-current={tab === t ? 'page' : undefined} className={`flex flex-col items-center justify-center gap-1 h-16 text-xs ${tab === t ? 'font-bold text-gray-900' : 'font-medium text-gray-600'}`}>
      <Icon className="w-6 h-6" />
      {label}
    </button>
  );
  return (
    <nav aria-label="Secciones" className="fixed inset-x-0 bottom-0 z-30 bg-white border-t border-gray-200 pb-[env(safe-area-inset-bottom)]">
      <div className="max-w-md mx-auto grid grid-cols-5 max-[359px]:grid-cols-[1fr_1fr_3.75rem_1.4fr_1fr] items-center">
        {TABS.slice(0, 2).map(item)}
        <button type="button" onClick={onAdd} aria-label="Registrar ingreso o gasto" className="justify-self-center w-14 h-14 grid place-items-center rounded-full bg-gray-900 text-white hover:bg-black active:scale-95 transition-transform">
          <IconPlus className="w-7 h-7" />
        </button>
        {TABS.slice(2).map(item)}
      </div>
    </nav>
  );
};
