export type TransactionType = 'ingreso' | 'gasto';

// Reestructuración de destinos de capital
export type TargetType = 'auto' | 'auto_producto' | 'auto_servicio' | 'ahorro' | 'personales' | 'negocio';

export interface Balances {
  ahorro: number;
  personales: number;
  negocio: number; // Reemplaza a 'inversion'
}

export interface Transaction {
  id: string;
  date: string;
  type: TransactionType | 'traspaso'; // traspaso: de 'source' a 'target', no es ingreso ni gasto
  value: number;
  target: TargetType;
  source?: keyof Balances; // solo en traspasos: cuenta de la que sale el dinero
  tags: string[]; // Nuevo: Vector para sub-categorías (ej. ['suscripcion', 'software'])
  description?: string;
  balancesSnapshot?: Balances; // Saldos tras el movimiento (puede faltar en respaldos antiguos)
  applied?: Balances; // Efecto exacto aplicado a cada cuenta, para deshacerlo sin recalcular el split
  order?: number; // Orden de registro (más alto = más reciente); la fecha puede ser retroactiva
}

export interface FixedExpense {
  id: string;
  name: string;
  value: number;
  day: number;
  target: TargetType;
  tags: string[];
  lastPaidMonthYear: string;
  isFloating?: boolean;
}

export interface SplitPercentages {
  ahorro: number;
  personales: number;
  negocio: number;
}

export interface SplitConfig {
  producto: SplitPercentages;
  servicio: SplitPercentages;
}

export interface AppState extends Balances {
  history: Transaction[];
  fixedExpenses: FixedExpense[];
  splitConfig?: SplitConfig; // Opcional por compatibilidad hacia atrás
}

export interface Snapshot {
  id: string;
  name: string;
  date: string;
  state: AppState;
}