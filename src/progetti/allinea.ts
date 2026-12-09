/**
 * La regola dell'allineamento con la cartella dei progetti, senza OneDrive:
 * le funzioni che ci parlano arrivano da fuori, così si prova da sola.
 */
import type { FileRemoto } from '../cloud/onedrive';
import { leggiIndice, type IndiceProgetto } from './indice';

export interface ProgettoInCopia {
  /** Nome del file nella cartella (`Villette Pellis.html`). */
  percorso: string;
  etag: string;
  modificato: string;
  indice: IndiceProgetto;
}

/** Un file della cartella che è una scheda: HTML, in cima alla cartella, non di servizio. */
export const eScheda = (percorso: string) =>
  /\.html?$/i.test(percorso) && !percorso.includes('/') && !percorso.startsWith('_');

export const ordina = (voci: ProgettoInCopia[]) =>
  [...voci].sort((a, b) => a.indice.titolo.localeCompare(b.indice.titolo, 'it'));

/**
 * Allinea la copia dell'indice con la cartella: tiene le voci con lo stesso
 * ETag, scarica e rilegge le altre, lascia cadere quelle sparite. Le funzioni
 * che parlano con OneDrive arrivano da fuori, così la regola si prova senza.
 * `ricorda` riceve ogni pagina scaricata, per metterla in cache.
 */
export async function allineaProgetti(
  copia: ProgettoInCopia[],
  elenca: () => Promise<FileRemoto[]>,
  scarica: (percorso: string, scarico: string) => Promise<string>,
  ricorda: (percorso: string, etag: string, html: string) => Promise<void> = async () => {},
): Promise<ProgettoInCopia[]> {
  const remoti = (await elenca()).filter((f) => eScheda(f.percorso));
  const vecchi = new Map(copia.map((v) => [v.percorso, v]));
  const out: ProgettoInCopia[] = [];
  for (const f of remoti) {
    const v = vecchi.get(f.percorso);
    if (v && v.etag === f.etag) {
      out.push(v);
      continue;
    }
    const html = await scarica(f.percorso, f.scarico);
    await ricorda(f.percorso, f.etag, html);
    out.push({ percorso: f.percorso, etag: f.etag, modificato: f.modificato, indice: leggiIndice(f.percorso, html) });
  }
  return ordina(out);
}

/**
 * Il nome con cui una pagina caricata va su OneDrive: quello del file, senza
 * i caratteri che OneDrive rifiuta, e con l'estensione `.html`.
 */
export function nomeCaricamento(nome: string): string {
  const senza = nome
    .replace(/\.html?$/i, '')
    .replace(/[\\/:*?"<>|#%]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[_.\s-]+/, '');
  return `${senza || 'Progetto'}.html`;
}
