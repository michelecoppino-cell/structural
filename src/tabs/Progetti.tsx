/**
 * Libreria → Progetti: le schede dei progetti fatti, da riprendere come
 * esempio quando se ne predimensiona uno simile.
 *
 * Una scheda di progetto è una pagina HTML intera (schemi degli impianti,
 * piante, schede di architettonico, strutture e costi) nella cartella
 * `strutturale/progetti/` del OneDrive. Qui se ne vede l'**indice breve** —
 * che progetto è e che argomenti tocca — e con «Apri» la pagina intera, nel
 * visore. Ogni scheda ha anche un link suo (`?scheda=progetti&apri=…`), da
 * tenere fra i preferiti o da incollare in una nota.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowSquareOut,
  ArrowsClockwise,
  Buildings,
  CloudSlash,
  DownloadSimple,
  LinkSimple,
  MagnifyingGlass,
  UploadSimple,
} from '@phosphor-icons/react';
import { ComandiScheda } from '../components/ComandiScheda';
import PannelloSincronia from '../cloud/PannelloSincronia';
import type { useSincronia } from '../cloud/useSincronia';
import { salvaConNome } from '../calc/salvataggio';
import { useProgetti, type PaginaAperta, type Progetti as ArchivioProgetti, type ProgettoInCopia } from '../progetti/archivio';
import { testoRicerca } from '../progetti/indice';

/** Dove sta il visore: Pages serve `visore.html` come `/visore`, il server di sviluppo no. */
const VISORE = import.meta.env.DEV ? '/visore.html' : '/visore';

/** Il link che apre una scheda di progetto direttamente. */
export const linkProgetto = (percorso: string) =>
  `${window.location.origin}/?scheda=progetti&apri=${encodeURIComponent(percorso)}`;

/** La scheda chiesta dall'indirizzo, se c'è. */
function apertaDaUrl(): string | null {
  try {
    const q = new URLSearchParams(window.location.search);
    return q.get('scheda') === 'progetti' ? q.get('apri') : null;
  } catch {
    return null;
  }
}

const messaggio = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function copiaLink(percorso: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(linkProgetto(percorso));
    return true;
  } catch {
    return false;
  }
}

/* ─────────────────────────── carta di un progetto ─────────────────────────── */

function Carta({
  voce,
  onApri,
  onAvviso,
}: {
  voce: ProgettoInCopia;
  onApri: () => void;
  onAvviso: (t: string) => void;
}) {
  const { indice } = voce;
  return (
    <article className="progetto-carta">
      <header className="progetto-carta-testa">
        <Buildings size={16} />
        <div>
          <h3 className="titolo">{indice.titolo}</h3>
          {indice.tipo && <span className="progetto-tipo">{indice.tipo}</span>}
        </div>
      </header>
      {indice.sottotitolo && <p className="progetto-sotto">{indice.sottotitolo}</p>}

      {indice.argomenti.length > 0 && (
        <dl className="progetto-argomenti">
          {indice.argomenti.map((g) => (
            <div key={g.titolo}>
              <dt>{g.titolo}</dt>
              <dd>{g.voci.join(' · ')}</dd>
            </div>
          ))}
        </dl>
      )}
      {!indice.dichiarato && (
        <p className="progetto-nota">Indice ricostruito dai titoli della pagina: la scheda non ne ha uno suo.</p>
      )}

      <footer className="progetto-comandi">
        <button type="button" className="btn btn-primary" onClick={onApri}>
          <ArrowSquareOut size={14} />
          Apri
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          title={linkProgetto(voce.percorso)}
          onClick={() =>
            void copiaLink(voce.percorso).then((ok) =>
              onAvviso(ok ? `Link di «${indice.titolo}» copiato.` : `Link: ${linkProgetto(voce.percorso)}`),
            )
          }
        >
          <LinkSimple size={14} />
          Copia link
        </button>
      </footer>
    </article>
  );
}

/* ─────────────────────────── visore ─────────────────────────── */

/**
 * La pagina intera, a tutto schermo, in una cornice isolata. La pagina arriva
 * al visore con un messaggio, quando il visore dice di essere pronto: prima
 * non c'è nessuno ad ascoltare.
 */
function Visore({
  percorso,
  voce,
  archivio,
  onChiudi,
}: {
  percorso: string;
  voce: ProgettoInCopia | undefined;
  archivio: ArchivioProgetti;
  onChiudi: () => void;
}) {
  const cornice = useRef<HTMLIFrameElement>(null);
  const [pagina, setPagina] = useState<PaginaAperta | null>(null);
  const [errore, setErrore] = useState('');
  const [pronto, setPronto] = useState(false);
  const [avviso, setAvviso] = useState('');
  const inviata = useRef(false);
  const titolo = voce?.indice.titolo ?? percorso.replace(/\.html?$/i, '');
  const { apri } = archivio;

  useEffect(() => {
    let vivo = true;
    apri(percorso)
      .then((p) => vivo && setPagina(p))
      .catch((e) => vivo && setErrore(messaggio(e)));
    return () => {
      vivo = false;
    };
  }, [apri, percorso]);

  useEffect(() => {
    const ascolta = (e: MessageEvent) => {
      if (e.source !== cornice.current?.contentWindow) return;
      if ((e.data as { tipo?: string } | null)?.tipo === 'visore-pronto') setPronto(true);
    };
    window.addEventListener('message', ascolta);
    return () => window.removeEventListener('message', ascolta);
  }, []);

  useEffect(() => {
    if (!pronto || !pagina || inviata.current) return;
    // l'origine della cornice è opaca («null»): un destinatario per nome non
    // esiste, e il messaggio va alla cornice che abbiamo in mano
    cornice.current?.contentWindow?.postMessage({ tipo: 'scheda-progetto', html: pagina.html }, '*');
    inviata.current = true;
  }, [pronto, pagina]);

  // l'indirizzo dice quale scheda è aperta: è il link da tenere
  useEffect(() => {
    try {
      window.history.replaceState(null, '', `/?scheda=progetti&apri=${encodeURIComponent(percorso)}`);
    } catch {
      // indirizzo non modificabile: il link si copia dal pulsante
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onChiudi();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [percorso, onChiudi]);

  const scarica = async () => {
    if (!pagina) return;
    const esito = await salvaConNome({
      nome: percorso,
      tipo: 'text/html',
      descrizione: 'Scheda di progetto',
      estensioni: ['.html'],
      contenuto: pagina.html,
    });
    if (esito !== 'annullato') setAvviso('Scheda salvata: si apre con qualunque browser, anche senza rete.');
  };

  return (
    <div className="progetto-visore" role="dialog" aria-modal="true" aria-label={`Scheda di progetto: ${titolo}`}>
      <div className="progetto-visore-barra">
        <button type="button" className="btn btn-secondary" onClick={onChiudi}>
          <ArrowLeft size={14} />
          Progetti
        </button>
        <span className="progetto-visore-titolo">
          <span>{titolo}</span>
          {voce?.indice.tipo && <small>{voce.indice.tipo}</small>}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-icon"
          title="Copia il link di questa scheda"
          aria-label="Copia il link di questa scheda"
          onClick={() =>
            void copiaLink(percorso).then((ok) => setAvviso(ok ? 'Link copiato.' : linkProgetto(percorso)))
          }
        >
          <LinkSimple size={14} />
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-icon"
          title="Salva la pagina sul dispositivo"
          aria-label="Salva la pagina sul dispositivo"
          disabled={!pagina}
          onClick={() => void scarica()}
        >
          <DownloadSimple size={14} />
        </button>
        {voce?.indice.fonte && (
          <a
            className="btn btn-secondary btn-icon"
            href={voce.indice.fonte}
            target="_blank"
            rel="noopener noreferrer"
            title="Apri l'originale su claude.ai"
            aria-label="Apri l'originale su claude.ai"
          >
            <ArrowSquareOut size={14} />
          </a>
        )}
        {pagina?.vecchia && <span className="progetto-visore-avviso">copia di questo dispositivo: OneDrive non risponde</span>}
        {avviso && <span className="progetto-visore-avviso">{avviso}</span>}
      </div>

      <div className="progetto-visore-corpo">
        {!pagina && !errore && <p className="progetto-visore-stato">Scarico la scheda da OneDrive…</p>}
        {errore && (
          <p className="progetto-visore-stato" role="alert">
            Non riesco ad aprire {percorso}: {errore}
          </p>
        )}
        {!errore && (
          <iframe
            ref={cornice}
            title={titolo}
            src={VISORE}
            // niente allow-same-origin: la scheda gira con origine opaca e non
            // vede né i dati né l'accesso Microsoft dell'app
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
            allow="clipboard-write; fullscreen"
            referrerPolicy="no-referrer"
            hidden={!pagina}
          />
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────── foglio ─────────────────────────── */

export default function Progetti({ sincronia }: { sincronia: ReturnType<typeof useSincronia> }) {
  const collegato = sincronia.stato !== 'scollegata' && sincronia.stato !== 'spenta';
  const archivio = useProgetti(collegato);
  const [q, setQ] = useState('');
  const [aperto, setAperto] = useState<string | null>(apertaDaUrl);
  const [avviso, setAvviso] = useState('');
  const [caricando, setCaricando] = useState(false);
  const scelta = useRef<HTMLInputElement>(null);

  const trovati = useMemo(() => {
    const parole = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!parole.length) return archivio.progetti;
    return archivio.progetti.filter((p) => {
      const t = testoRicerca(p.indice);
      return parole.every((w) => t.includes(w));
    });
  }, [archivio.progetti, q]);

  const chiudi = useCallback(() => {
    setAperto(null);
    try {
      window.history.replaceState(null, '', window.location.pathname);
    } catch {
      // niente da ripulire
    }
  }, []);

  const carica = async (file: FileList | null) => {
    if (!file?.length) return;
    setCaricando(true);
    setAvviso('');
    try {
      const esiti = await archivio.carica([...file], (nome) =>
        window.confirm(`«${nome}» c'è già nella cartella dei progetti. Sostituirlo con questo?`),
      );
      setAvviso(esiti.join(' '));
    } catch (e) {
      setAvviso(`Caricamento non riuscito: ${messaggio(e)}`);
    } finally {
      setCaricando(false);
      if (scelta.current) scelta.current.value = '';
    }
  };

  if (aperto) {
    return (
      <Visore
        key={aperto}
        percorso={aperto}
        voce={archivio.progetti.find((p) => p.percorso === aperto)}
        archivio={archivio}
        onChiudi={chiudi}
      />
    );
  }

  const n = archivio.progetti.length;

  return (
    <div className="stack progetti">
      <ComandiScheda>
        <div className="norma-ricerca">
          <MagnifyingGlass size={14} />
          <input
            className="input"
            type="search"
            value={q}
            placeholder="Cerca nei progetti (setti, platea, prefabbricato, sismico, VRF…)"
            aria-label="Cerca nei progetti"
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <span className="calc-conteggio">
          {q.trim() ? `${trovati.length} di ${n}` : n} {n === 1 ? 'progetto' : 'progetti'}
        </span>
        {collegato && (
          <>
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              title="Rileggi la cartella su OneDrive"
              aria-label="Aggiorna i progetti"
              disabled={archivio.stato === 'in-corso'}
              onClick={() => void archivio.aggiorna()}
            >
              <ArrowsClockwise size={14} />
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              title="Carica pagine HTML nella cartella strutturale/progetti/ del OneDrive"
              disabled={caricando}
              onClick={() => scelta.current?.click()}
            >
              <UploadSimple size={14} />
              {caricando ? 'Carico…' : 'Aggiungi'}
            </button>
            <input
              ref={scelta}
              type="file"
              accept=".html,.htm,text/html"
              multiple
              hidden
              onChange={(e) => void carica(e.target.files)}
            />
          </>
        )}
      </ComandiScheda>

      <p className="note progetti-intro">
        Progetti fatti, da riprendere come esempio. Ogni progetto è una pagina HTML nella cartella{' '}
        <code>strutturale/progetti/</code> del OneDrive: qui c'è l'indice di quello che contiene, «Apri» la mostra intera.
      </p>

      {avviso && (
        <p className="base-avviso" role="status">
          {avviso}
        </p>
      )}
      {archivio.stato === 'errore' && (
        <p className="base-avviso">
          OneDrive non ha risposto: {archivio.errore}.{n > 0 && ' Leggi l’indice rimasto su questo dispositivo.'}
        </p>
      )}
      {archivio.stato === 'scaduta' && (
        <p className="base-avviso">L’accesso Microsoft è scaduto: ricollegati dal pannello OneDrive qui sotto.</p>
      )}
      {archivio.stato === 'in-corso' && n === 0 && <p className="note">Leggo la cartella su OneDrive…</p>}

      {!collegato && (
        <section className="panel">
          <div className="panel-body sincronia">
            <span className="norma-sigla">
              <CloudSlash size={15} />
              I progetti stanno su OneDrive
            </span>
            <p className="note">
              Collega OneDrive qui sotto per leggere la cartella <code>strutturale/progetti/</code>.
              {n > 0 && ' Intanto vedi l’indice rimasto su questo dispositivo.'}
            </p>
          </div>
        </section>
      )}

      {collegato && archivio.stato === 'pronta' && n === 0 && (
        <p className="note">
          La cartella <code>strutturale/progetti/</code> è vuota. Carica le pagine HTML dei progetti con «Aggiungi», oppure
          copiale lì da OneDrive.
        </p>
      )}

      {q.trim() && trovati.length === 0 && n > 0 && <p className="note">Nessun progetto corrisponde.</p>}

      <div className="progetti-carte">
        {trovati.map((p) => (
          <Carta key={p.percorso} voce={p} onApri={() => setAperto(p.percorso)} onAvviso={setAvviso} />
        ))}
      </div>

      {(!collegato || archivio.stato === 'scaduta') && <PannelloSincronia sincronia={sincronia} />}
    </div>
  );
}
