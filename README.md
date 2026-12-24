# Finance Flow (Lumtech)

PWA de control financiero personal y de negocio. Sin configuración, todo se guarda en el navegador (IndexedDB vía localforage). Con Firebase configurado, los datos se guardan en tu cuenta de Google y se sincronizan entre dispositivos: ver [FIREBASE.md](FIREBASE.md).

## Funciones

- Tres cuentas: **Reserva (ahorro)**, **Personales** y **Lumtech (negocio)**.
- Ingresos con reparto automático configurable para productos y servicios (se reparte en centavos exactos).
- Traspasos entre cuentas, que no cuentan como ingreso ni gasto.
- Gastos fijos (quincenales, mensuales, bimestrales, trimestrales, semestrales o anuales), que se cobran solos, incluidos los atrasados, y gastos flotantes, que se pagan a mano.
- Resumen mensual, auditoría por etiquetas e historial con búsqueda, edición y opción de deshacer.
- Etiquetas propias, con sugerencias de las más usadas.
- Comparación del gasto con el mes anterior y gráfica de ingresos y gastos de seis meses.
- Modo oscuro según la configuración del dispositivo.
- Respaldos en archivo JSON y puntos de restauración dentro del navegador.
- Funciona sin conexión una vez cargada (service worker solo en producción).
- Opcional: respaldo en la nube y sincronización entre dispositivos con Firebase (inicio de sesión con Google).

## Desarrollo

Requisitos: Node.js 20+

```bash
npm install
npm run dev        # servidor de desarrollo en http://localhost:3000
npm run typecheck  # revisión de tipos
npm run build      # revisión de tipos + build de producción en dist/
npm run preview    # sirve dist/ (para probar la PWA y el modo offline)
```

## Estructura

| Archivo | Contenido |
| --- | --- |
| `store.ts` | Estado global (zustand) y todas las operaciones sobre saldos |
| `ledger.ts` | Modelo de almacenamiento: saldos base + movimientos; conversión con el formato de exportación |
| `repo.ts` / `cloud.ts` | Almacenamiento local (IndexedDB) o en la nube (Firestore + Google) |
| `finance.ts` | Reparto en centavos y cálculo de gastos fijos vencidos |
| `normalize.ts` | Validación de respaldos, puntos de restauración y datos antiguos |
| `format.ts` | Formato de montos y fechas; nombre y color de cada cuenta |
| `db.ts` | Persistencia en IndexedDB |
| `public/sw.js` | Service worker (caché offline) |
| `components/` | Interfaz: Inicio, Pagos, Movimientos y Más (`*Page.tsx`), formularios en hojas (`*Form.tsx`) y avisos (`feedback.tsx`) |
| `index.css` / `tailwind.config.js` | Estilos (Tailwind se compila con el build) |
