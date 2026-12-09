/**
 * L'indice breve di una scheda di progetto.
 *
 * Una scheda di progetto è una pagina HTML intera — schemi degli impianti,
 * piante con i pallini, schede di architettonico, strutture e costi — fatta
 * con Claude a partire dai documenti di una commessa, e salvata nella
 * cartella `strutturale/progetti/` del OneDrive. L'app non la ridisegna: ne
 * mostra l'**indice** (di che progetto si tratta e che argomenti tocca) e la
 * apre intera nel visore.
 *
 * L'indice sta scritto dentro la pagina stessa, in un blocco che il browser
 * non esegue:
 *
 * ```html
 * <script type="application/json" id="indice-progetto">
 * { "titolo": "Villette Pellis",
 *   "sottotitolo": "4 villette a schiera a Fagagna · Commessa 13",
 *   "tipo": "Nuova costruzione · residenziale privato",
 *   "argomenti": [ { "titolo": "Strutture", "voci": ["Sistema a setti", "…"] } ],
 *   "fonte": "https://claude.ai/artifact/…" }
 * </script>
 * ```
 *
 * Così il file resta uno solo — quello che si sposta, si copia o si manda a
 * qualcuno porta con sé il proprio indice. Una pagina che il blocco non ce
 * l'ha si mostra lo stesso: titolo dal `<title>` e argomenti dai titoli delle
 * sezioni che si trovano nel sorgente.
 */

export interface GruppoArgomenti {
  titolo: string;
  voci: string[];
}

export interface IndiceProgetto {
  titolo: string;
  sottotitolo: string;
  tipo: string;
  argomenti: GruppoArgomenti[];
  /** Dov'è l'originale (l'artefatto su claude.ai), se il blocco lo dice. */
  fonte: string;
  /** `true` se l'indice è scritto nella pagina, `false` se ricostruito dai titoli. */
  dichiarato: boolean;
}

export const ID_BLOCCO = 'indice-progetto';

/** Quanti argomenti si mostrano al massimo quando l'indice si ricostruisce dai titoli. */
const MAX_VOCI_RICOSTRUITE = 12;

const BLOCCO = new RegExp(
  `<script\\b[^>]*\\bid\\s*=\\s*["']?${ID_BLOCCO}["']?[^>]*>([\\s\\S]*?)</script\\s*>`,
  'i',
);

/** Titoli di sezione che ci sono in ogni scheda e non dicono niente del progetto. */
const TITOLI_DI_SERVIZIO = [
  /^appunti\b/i,
  /^perché si fa$/i,
  /^in breve$/i,
  /^gli interventi$/i,
  /^le schede dell'edificio$/i,
];

const ENTITA: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Le entità HTML di un testo, sciolte: `E&amp;C` → `E&C`, `&#x27;` → `'`. */
export function sciogliEntita(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (tutta, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : tutta;
    }
    return ENTITA[e.toLowerCase()] ?? tutta;
  });
}

const pulito = (v: unknown, max = 200): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Gli argomenti del blocco: gruppi con le loro voci, o una lista semplice. */
function argomentiDa(v: unknown): GruppoArgomenti[] {
  if (!Array.isArray(v)) return [];
  if (v.every((x) => typeof x === 'string')) {
    const voci = v.map((x) => pulito(x)).filter(Boolean);
    return voci.length ? [{ titolo: 'Argomenti', voci }] : [];
  }
  return v
    .map((g): GruppoArgomenti | null => {
      if (!g || typeof g !== 'object') return null;
      const o = g as Record<string, unknown>;
      const voci = Array.isArray(o.voci) ? o.voci.map((x) => pulito(x)).filter(Boolean) : [];
      const titolo = pulito(o.titolo, 60);
      return titolo || voci.length ? { titolo: titolo || 'Argomenti', voci } : null;
    })
    .filter((g): g is GruppoArgomenti => g !== null);
}

/** Il blocco dell'indice, se c'è ed è JSON leggibile. */
function bloccoDichiarato(html: string): Record<string, unknown> | null {
  const m = BLOCCO.exec(html);
  if (!m) return null;
  try {
    const dati: unknown = JSON.parse(m[1]);
    return dati && typeof dati === 'object' && !Array.isArray(dati) ? (dati as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Il testo del `<title>`, o il nome del file senza estensione. */
function titoloPagina(html: string, file: string): string {
  const m = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html);
  const t = m ? pulito(sciogliEntita(m[1])) : '';
  return t || file.replace(/\.html?$/i, '');
}

/**
 * I titoli di sezione (`<h2>`, `<h3>`) che si leggono nel sorgente, anche
 * dentro le stringhe degli script che li disegnano: sono quasi sempre l'indice
 * vero della pagina. Si scartano quelli costruiti al volo (`' + esc(…) + '`) e
 * quelli che ci sono in ogni scheda.
 */
export function titoliSezioni(html: string): string[] {
  const visti = new Set<string>();
  const out: string[] = [];
  for (const m of html.matchAll(/<h[23]\b[^>]*>([^<]{3,120})<\/h[23]>/gi)) {
    const t = pulito(sciogliEntita(m[1].replace(/\\'/g, "'")), 90);
    if (!t || /['"]\s*\+|\$\{|\besc\(/.test(t)) continue;
    if (TITOLI_DI_SERVIZIO.some((r) => r.test(t))) continue;
    const chiave = t.toLowerCase();
    if (visti.has(chiave)) continue;
    visti.add(chiave);
    out.push(t);
  }
  return out;
}

/** L'indice di una scheda di progetto, dal suo HTML. */
export function leggiIndice(file: string, html: string): IndiceProgetto {
  const d = bloccoDichiarato(html);
  if (d) {
    return {
      titolo: pulito(d.titolo, 120) || titoloPagina(html, file),
      sottotitolo: pulito(d.sottotitolo, 240),
      tipo: pulito(d.tipo, 120),
      argomenti: argomentiDa(d.argomenti),
      fonte: /^https:\/\//i.test(pulito(d.fonte, 300)) ? pulito(d.fonte, 300) : '',
      dichiarato: true,
    };
  }
  const voci = titoliSezioni(html).slice(0, MAX_VOCI_RICOSTRUITE);
  return {
    titolo: titoloPagina(html, file),
    sottotitolo: '',
    tipo: '',
    argomenti: voci.length ? [{ titolo: 'Argomenti', voci }] : [],
    fonte: '',
    dichiarato: false,
  };
}

/** Una pagina HTML vera, non un file qualunque rinominato. */
export function sembraHtml(testo: string): boolean {
  return /^\s*(<!--[\s\S]*?-->\s*)*<(!doctype\s+html|html\b)/i.test(testo);
}

/** Il testo su cui cercare un progetto: titolo, tipo, sottotitolo e argomenti. */
export function testoRicerca(i: IndiceProgetto): string {
  return [i.titolo, i.tipo, i.sottotitolo, ...i.argomenti.flatMap((g) => [g.titolo, ...g.voci])]
    .join(' ')
    .toLowerCase();
}
