/**
 * Le schede di progetto su OneDrive: la cartella `strutturale/progetti/`.
 *
 * Una scheda è un file `.html` intero. Le regole sono quelle della Base:
 *
 *  - **OneDrive è la verità**: le pagine arrivano da fuori (le fa Claude, si
 *    copiano a mano nella cartella), qui si leggono e basta — tranne il
 *    caricamento di una pagina nuova, che non scrive mai sopra un file che
 *    c'è senza chiederlo;
 *  - **si scarica solo quello che è cambiato**: dell'indice si tiene una copia
 *    in `localStorage` con l'ETag di ogni file, e un file con lo stesso ETag
 *    non si riscarica. Una pagina pesa un mega: sette progetti sono sette
 *    mega la prima volta, e poi niente finché uno non cambia;
 *  - **la pagina intera sta nella cache del browser** (Cache API, non
 *    `localStorage`, che non la conterrebbe): una scheda già aperta si
 *    riapre anche senza rete, in cantiere.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { account, ServeAccesso, SINCRONIA_CONFIGURATA } from '../cloud/auth';
import { caricaFile, elencaFile, leggiTesto } from '../cloud/onedrive';
import { sembraHtml } from './indice';
import { allineaProgetti, nomeCaricamento, ordina, type ProgettoInCopia } from './allinea';

export { eScheda, type ProgettoInCopia } from './allinea';

/** La cartella delle schede di progetto, dentro quella dell'app. */
export const CARTELLA_PROGETTI = 'progetti';

/** Dove sta la copia dell'indice per leggere senza rete. */
const CHIAVE_COPIA = 'structural:progetti';

/** La cache del browser con le pagine intere. */
const CACHE = 'structural-progetti';

/* ───────────────────────── copia e cache ───────────────────────── */

function leggiCopia(): ProgettoInCopia[] {
  try {
    const grezza = localStorage.getItem(CHIAVE_COPIA);
    const dati = grezza ? (JSON.parse(grezza) as { voci?: ProgettoInCopia[] }) : null;
    return Array.isArray(dati?.voci)
      ? dati.voci.filter((v) => typeof v?.percorso === 'string' && v.indice && typeof v.indice.titolo === 'string')
      : [];
  } catch {
    return [];
  }
}

function scriviCopia(voci: ProgettoInCopia[]): void {
  try {
    localStorage.setItem(CHIAVE_COPIA, JSON.stringify({ voci }));
  } catch {
    // storage pieno o spento: l'elenco si rilegge da OneDrive la volta dopo
  }
}

const chiaveCache = (percorso: string) => `/progetti-html/${encodeURIComponent(percorso)}`;

async function inCache(percorso: string, etag: string, html: string): Promise<void> {
  try {
    const c = await caches.open(CACHE);
    await c.put(
      chiaveCache(percorso),
      new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Etag': etag } }),
    );
  } catch {
    // cache spenta (navigazione privata): la pagina si riscaricherà all'apertura
  }
}

async function daCache(percorso: string): Promise<{ etag: string; html: string } | null> {
  try {
    const c = await caches.open(CACHE);
    const r = await c.match(chiaveCache(percorso));
    return r ? { etag: r.headers.get('X-Etag') ?? '', html: await r.text() } : null;
  } catch {
    return null;
  }
}

/* ───────────────────────── il gancio per la scheda ───────────────────────── */

export type StatoProgetti = 'spenta' | 'scollegata' | 'in-corso' | 'pronta' | 'scaduta' | 'errore';

/** Una pagina pronta da mostrare; `vecchia` se è la copia in cache perché OneDrive non risponde. */
export interface PaginaAperta {
  html: string;
  vecchia: boolean;
}

export function useProgetti(collegato: boolean) {
  const [voci, setVoci] = useState<ProgettoInCopia[]>(leggiCopia);
  const [stato, setStato] = useState<StatoProgetti>(SINCRONIA_CONFIGURATA ? 'scollegata' : 'spenta');
  const [errore, setErrore] = useState('');
  const vociRef = useRef(voci);
  vociRef.current = voci;

  const aggiorna = useCallback(async () => {
    if (!SINCRONIA_CONFIGURATA) return;
    if (!account()) {
      setStato('scollegata');
      return;
    }
    setStato('in-corso');
    setErrore('');
    try {
      const nuove = await allineaProgetti(
        vociRef.current,
        () => elencaFile(CARTELLA_PROGETTI, 1),
        (p, scarico) => leggiTesto(`${CARTELLA_PROGETTI}/${p}`, scarico),
        inCache,
      );
      vociRef.current = nuove;
      setVoci(nuove);
      scriviCopia(nuove);
      setStato('pronta');
    } catch (e) {
      if (e instanceof ServeAccesso) setStato('scaduta');
      else {
        setStato('errore');
        setErrore(e instanceof Error ? e.message : String(e));
      }
    }
  }, []);

  useEffect(() => {
    if (collegato) void aggiorna();
    else setStato(SINCRONIA_CONFIGURATA ? 'scollegata' : 'spenta');
  }, [collegato, aggiorna]);

  /**
   * La pagina intera di un progetto: dalla cache se è la versione dell'indice,
   * altrimenti da OneDrive. Senza rete si ripiega sulla copia in cache, anche
   * se vecchia, e lo si dice.
   */
  const apri = useCallback(async (percorso: string): Promise<PaginaAperta> => {
    const voce = vociRef.current.find((v) => v.percorso === percorso);
    const inCopia = await daCache(percorso);
    if (inCopia && voce && inCopia.etag === voce.etag) return { html: inCopia.html, vecchia: false };
    try {
      const html = await leggiTesto(`${CARTELLA_PROGETTI}/${percorso}`);
      if (voce) await inCache(percorso, voce.etag, html);
      return { html, vecchia: false };
    } catch (e) {
      if (inCopia) return { html: inCopia.html, vecchia: true };
      throw e;
    }
  }, []);

  /**
   * Carica delle pagine nella cartella. Un file che non è HTML si scarta, uno
   * con un nome già preso si sovrascrive solo se `sovrascrivi` lo conferma.
   * Restituisce, per ciascuno, com'è andata.
   */
  const carica = useCallback(
    async (file: File[], sovrascrivi: (nome: string) => boolean): Promise<string[]> => {
      const esiti: string[] = [];
      for (const f of file) {
        const nome = nomeCaricamento(f.name);
        const testo = await f.text();
        if (!sembraHtml(testo)) {
          esiti.push(`${f.name}: non è una pagina HTML, non l'ho caricato.`);
          continue;
        }
        const dati = new Blob([testo], { type: 'text/html; charset=utf-8' });
        const rel = `${CARTELLA_PROGETTI}/${nome}`;
        if ((await caricaFile(rel, dati)) === 'esiste') {
          if (!sovrascrivi(nome)) {
            esiti.push(`${nome}: c'era già, l'ho lasciato com'era.`);
            continue;
          }
          await caricaFile(rel, dati, { sovrascrivi: true });
        }
        esiti.push(`${nome}: caricato.`);
      }
      await aggiorna();
      return esiti;
    },
    [aggiorna],
  );

  const progetti = useMemo(() => ordina(voci), [voci]);
  return { progetti, stato, errore, aggiorna, apri, carica };
}

export type Progetti = ReturnType<typeof useProgetti>;
