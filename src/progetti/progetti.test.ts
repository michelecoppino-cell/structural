import { describe, expect, it } from 'vitest';
import { leggiIndice, sciogliEntita, sembraHtml, testoRicerca, titoliSezioni } from './indice';
import { allineaProgetti, eScheda, nomeCaricamento, type ProgettoInCopia } from './allinea';
import type { FileRemoto } from '../cloud/onedrive';

const CON_INDICE = `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8">
<title>Impianti Villette Pellis</title>
<script type="application/json" id="indice-progetto">
{"titolo": "Villette Pellis",
 "sottotitolo": "4 villette a schiera a Fagagna · Commessa 13",
 "tipo": "Nuova costruzione · residenziale privato",
 "argomenti": [
   {"titolo": "Strutture", "voci": ["Sistema a setti", "Materiali e terreno"]},
   {"titolo": "Costi", "voci": ["Offerte di gara"]}
 ],
 "fonte": "https://claude.ai/artifact/abc"}
</script>
<style>body{}</style></head><body><h1>Villette</h1></body></html>`;

const SENZA_INDICE = `<!DOCTYPE html><html><head><title>Edificio servizi E&amp;C Room – ABS</title></head>
<body>
<div class=view><section><h3>Appunti</h3></section></div>
<script>
const DOC = {
  ar: '<section><h3>L\\'edificio in breve</h3><p>…</p></section><section><h3>Locali</h3></section>',
  st: '<section><h3>Struttura</h3></section><section><h3>Locali</h3></section>'
};
card.innerHTML = '<h3>' + esc(S.t) + '</h3>';
x.innerHTML = '<section><h3>Perché si fa</h3>' + y + '<section><h3>In breve</h3>';
</script>
</body></html>`;

describe('indice di una scheda di progetto', () => {
  it('legge il blocco dichiarato nella pagina', () => {
    const i = leggiIndice('Villette Pellis.html', CON_INDICE);
    expect(i.dichiarato).toBe(true);
    expect(i.titolo).toBe('Villette Pellis');
    expect(i.tipo).toBe('Nuova costruzione · residenziale privato');
    expect(i.argomenti).toEqual([
      { titolo: 'Strutture', voci: ['Sistema a setti', 'Materiali e terreno'] },
      { titolo: 'Costi', voci: ['Offerte di gara'] },
    ]);
    expect(i.fonte).toBe('https://claude.ai/artifact/abc');
  });

  it('senza blocco ricostruisce titolo e argomenti dai titoli di sezione', () => {
    const i = leggiIndice('E&C Room ABS.html', SENZA_INDICE);
    expect(i.dichiarato).toBe(false);
    expect(i.titolo).toBe('Edificio servizi E&C Room – ABS');
    // niente titoli costruiti al volo, niente doppioni, niente titoli di servizio
    expect(i.argomenti).toEqual([{ titolo: 'Argomenti', voci: ["L'edificio in breve", 'Locali', 'Struttura'] }]);
  });

  it('una lista semplice di argomenti diventa un gruppo solo', () => {
    const html = CON_INDICE.replace(/"argomenti": \[[\s\S]*?\n \],/, '"argomenti": ["Setti", "Platea"],');
    expect(leggiIndice('x.html', html).argomenti).toEqual([{ titolo: 'Argomenti', voci: ['Setti', 'Platea'] }]);
  });

  it('un blocco illeggibile non rompe niente: si ripiega sui titoli', () => {
    const html = CON_INDICE.replace('"titolo": "Villette Pellis",', '"titolo": Villette,');
    const i = leggiIndice('Villette Pellis.html', html);
    expect(i.dichiarato).toBe(false);
    expect(i.titolo).toBe('Impianti Villette Pellis');
  });

  it('la fonte vale solo se è un indirizzo https', () => {
    const html = CON_INDICE.replace('https://claude.ai/artifact/abc', 'javascript:alert(1)');
    expect(leggiIndice('x.html', html).fonte).toBe('');
  });

  it('senza titolo né blocco resta il nome del file', () => {
    expect(leggiIndice('Casa Coppino.html', '<!DOCTYPE html><html><body></body></html>').titolo).toBe('Casa Coppino');
  });

  it('scioglie le entità HTML', () => {
    expect(sciogliEntita('E&amp;C &#x27;a&#39; &lt;b&gt; &quot;c&quot; &unknown;')).toBe(`E&C 'a' <b> "c" &unknown;`);
  });

  it('i titoli di sezione si leggono anche dentro le stringhe degli script', () => {
    expect(titoliSezioni(SENZA_INDICE)).toEqual(["L'edificio in breve", 'Locali', 'Struttura']);
  });

  it('riconosce una pagina HTML vera', () => {
    expect(sembraHtml('<!DOCTYPE html><html>')).toBe(true);
    expect(sembraHtml('  <!-- nota -->\n<html lang="it">')).toBe(true);
    expect(sembraHtml('{"titolo": "json"}')).toBe(false);
    expect(sembraHtml('# Markdown')).toBe(false);
  });

  it('la ricerca guarda titolo, tipo e argomenti', () => {
    const t = testoRicerca(leggiIndice('x.html', CON_INDICE));
    expect(t).toContain('setti');
    expect(t).toContain('residenziale');
    expect(t).toContain('costi');
  });
});

describe('cartella dei progetti su OneDrive', () => {
  const remoto = (percorso: string, etag: string): FileRemoto => ({
    percorso,
    etag,
    modificato: '2026-12-09T10:00:00Z',
    scarico: '',
  });

  it('una scheda è un HTML in cima alla cartella, non di servizio', () => {
    expect(eScheda('Villette Pellis.html')).toBe(true);
    expect(eScheda('vecchio.HTM')).toBe(true);
    expect(eScheda('note.md')).toBe(false);
    expect(eScheda('_archivio.html')).toBe(false);
    expect(eScheda('sotto/cartella.html')).toBe(false);
  });

  it('riscarica solo i file con un ETag nuovo e lascia cadere quelli spariti', async () => {
    const copia: ProgettoInCopia[] = [
      { percorso: 'A.html', etag: '1', modificato: '', indice: leggiIndice('A.html', CON_INDICE) },
      { percorso: 'Sparito.html', etag: '1', modificato: '', indice: leggiIndice('Sparito.html', '') },
    ];
    const scaricati: string[] = [];
    const ricordati: string[] = [];
    const nuove = await allineaProgetti(
      copia,
      async () => [remoto('A.html', '1'), remoto('B.html', '7'), remoto('note.md', '3')],
      async (p) => {
        scaricati.push(p);
        return SENZA_INDICE;
      },
      async (p, etag) => {
        ricordati.push(`${p}@${etag}`);
      },
    );
    expect(scaricati).toEqual(['B.html']);
    expect(ricordati).toEqual(['B.html@7']);
    expect(nuove.map((v) => v.percorso)).toEqual(['B.html', 'A.html']); // in ordine di titolo
    expect(nuove[1]).toBe(copia[0]);
  });

  it('il nome di un file caricato è pulito e finisce in .html', () => {
    expect(nomeCaricamento('Villette Pellis.html')).toBe('Villette Pellis.html');
    expect(nomeCaricamento('E&C Room: ABS?.htm')).toBe('E&C Room- ABS-.html');
    expect(nomeCaricamento('_nascosto.html')).toBe('nascosto.html');
    expect(nomeCaricamento('.html')).toBe('Progetto.html');
  });
});
