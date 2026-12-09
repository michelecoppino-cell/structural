import { BookOpenText, Buildings, Table } from '@phosphor-icons/react';
import { useStore } from '../state/store';
import { Seg } from '../components/ui';
import Normativa from './Normativa';
import Utili from './Utili';
import Progetti from './Progetti';
import type { useSincronia } from '../cloud/useSincronia';

/**
 * I fogli della libreria: l'indice delle norme, le tabelle di lavoro e le
 * schede dei progetti fatti, da riprendere come esempio.
 */
type Foglio = 'norme' | 'utili' | 'progetti';

const FOGLI: { id: Foglio; label: string; icon: React.ReactNode }[] = [
  { id: 'norme', label: 'Norme', icon: <BookOpenText size={14} /> },
  { id: 'utili', label: 'Utili', icon: <Table size={14} /> },
  { id: 'progetti', label: 'Progetti', icon: <Buildings size={14} /> },
];

/** Ogni foglio diverso da «Norme» ha la sua apertura nello stato dell'interfaccia. */
const APERTURE: Partial<Record<Foglio, string>> = { utili: 'libreria-utili', progetti: 'libreria-progetti' };

/**
 * Scheda Libreria: sopra la scelta del foglio, sotto il foglio scelto.
 * Il foglio attivo sta nello stato dell'interfaccia, così tornando alla scheda
 * si riapre dov'era — le tabelle si consultano avanti e indietro.
 */
export default function Libreria({ sincronia }: { sincronia: ReturnType<typeof useSincronia> }) {
  const { state, dispatch } = useStore();
  const foglio: Foglio = state.ui.open['libreria-progetti']
    ? 'progetti'
    : state.ui.open['libreria-utili']
      ? 'utili'
      : 'norme';

  /** Passa a un foglio: accende la sua apertura e spegne le altre. */
  const vai = (f: Foglio) => {
    for (const [id, chiave] of Object.entries(APERTURE) as [Foglio, string][]) {
      if (Boolean(state.ui.open[chiave]) !== (id === f)) dispatch({ type: 'toggleOpen', id: chiave });
    }
  };

  return (
    <div className="stack">
      <div className="libreria-fogli">
        <Seg
          value={foglio}
          options={FOGLI}
          label="Foglio della libreria"
          ruolo="tabs"
          idPannello="libreria-corpo"
          onChange={(f) => {
            if (f !== foglio) vai(f);
          }}
        />
      </div>

      <div id="libreria-corpo">
        {foglio === 'utili' ? (
          <Utili />
        ) : foglio === 'progetti' ? (
          <Progetti sincronia={sincronia} />
        ) : (
          <Normativa sincronia={sincronia} />
        )}
      </div>
    </div>
  );
}
