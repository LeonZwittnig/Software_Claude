// Tests der Spiellogik ohne Browser. Aufruf: node tests/logik.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const m = html.match(/<script id="spiel-logik">([\s\S]*?)<\/script>/);
assert(m, 'Logik-Skript nicht gefunden');
const kontext = {};
vm.createContext(kontext);
vm.runInContext(m[1], kontext);
const { CONFIG, Spiel, leseKarte, GELAENDE } = kontext.TD;

// Optionaler Filter: node tests/logik.test.js Fels  → nur Tests mit „Fels“ im Namen.
const filter = process.argv[2];
let bestanden = 0, fehler = 0;
function test(name, fn) {
  if (filter && !name.includes(filter)) return;
  try { fn(); bestanden++; console.log('  ok   ' + name); }
  catch (e) { fehler++; console.log('  FEHL ' + name + '\n       ' + (e.stack || e)); }
}
function neuesSpiel() { const s = new Spiel(CONFIG, 12345); s.geld = 1e9; return s; }
function laufe(s, sekunden, dt = 1 / 60, jeSchritt) {
  for (let t = 0; t < sekunden; t += dt) { s.aktualisiere(dt); if (jeSchritt) jeSchritt(); }
}
const zelle = (s, i) => [i % s.spalten, Math.floor(i / s.spalten)];

// Karte 30 × 22 mit dem Weg links → rechts (Zeilen 9–12). setze(gitter) darf Zeichen ändern.
function testKarte(setze) {
  const g = [];
  for (let y = 0; y < 22; y++) {
    const z = Array(30).fill('.');
    if (y >= 9 && y <= 12) { z[0] = 'A'; z[29] = 'a'; }
    g.push(z);
  }
  if (setze) setze(g);
  return g.map(z => z.join(''));
}
// Konfiguration mit genau einem Test-Level.
function mitLevel(teil) {
  const basis = CONFIG.level.find(l => l.id === 'kreuzung');
  const level = Object.assign({}, basis, { id: 'test', name: 'Test', karte: testKarte(), wege: [{ name: 'Weg A', abWelle: 1 }] }, teil);
  return Object.assign({}, CONFIG, { level: [level], standardLevel: 'test' });
}

console.log('Spiellogik-Tests');

test('Bau, der den Weg links → rechts blockiert, wird abgelehnt', () => {
  const s = neuesSpiel();
  // Senkrechte Mauer in Spalte 6–7 über alle Zeilen, letzte Lücke unten.
  for (let y = 0; y < s.zeilen - 2; y += 2) assert(s.baue('basis', 6, y).ok, 'Mauerteil y=' + y);
  const r = s.baue('basis', 6, s.zeilen - 2);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.grund, 'Der Weg wäre blockiert');
  assert.strictEqual(s.turmAn(6, s.zeilen - 1), null, 'Turm darf nicht stehen');
  assert(s.pfad(0), 'Weg bleibt offen');
});

test('Bau, der den Weg oben → unten blockiert, wird abgelehnt', () => {
  const s = neuesSpiel();
  for (let x = 2; x < s.spalten - 2; x += 2) assert(s.baue('basis', x, 6).ok, 'Mauerteil x=' + x);
  const r = s.baue('basis', 0, 6);
  assert(r.ok, 'Lücke links darf zu, rechts bleibt offen: ' + r.grund);
  const r2 = s.baue('basis', s.spalten - 2, 6);
  assert.strictEqual(r2.ok, false);
  assert.strictEqual(r2.grund, 'Der Weg wäre blockiert');
});

test('Bau auf Feld mit Gegner wird abgelehnt', () => {
  const s = neuesSpiel();
  s.zustand = 'läuft';
  const g = s.erzeugeGegner('normal', 0, 1);
  laufe(s, 1.5);
  const gx = g.zelle % s.spalten, gy = Math.floor(g.zelle / s.spalten);
  const r = s.baue('basis', gx, gy);
  assert.strictEqual(r.ok, false);
  assert(/Gegner|Eingang/.test(r.grund), r.grund);
});

test('Gegner finden nach Bauen und Verkaufen einen neuen Weg', () => {
  const s = neuesSpiel();
  s.zustand = 'läuft'; s.wellenTimer = 1e9; // keine automatischen Wellen
  const vorher = s.wege[0].feld.slice();
  const g = s.erzeugeGegner('normal', 0, 1);
  g.hp = g.maxHp = 1e12; // Türme dürfen ihn nicht besiegen
  laufe(s, 2);
  assert(!g.tot);
  // Querwand vor dem Gegner, nur oben und unten Lücken.
  const wandX = Math.floor(g.x) + 3;
  let gebaut = [];
  for (let y = 2; y < s.zeilen - 2; y += 2) {
    const r = s.baue('basis', wandX, y);
    if (r.ok) gebaut.push(r.turm);
  }
  assert(gebaut.length >= 6, 'Wand gebaut: ' + gebaut.length);
  assert(s.wege[0].feld[s.idx(0, 10)] > vorher[s.idx(0, 10)], 'Weg ist länger geworden');
  // Gegner läuft bis zum Ausgang und betritt nie einen Turm.
  let maxSchritte = 60 * 120;
  while (!g.tot && maxSchritte--) {
    s.aktualisiere(1 / 60);
    assert(s.belegt[s.idx(Math.floor(g.x), Math.floor(g.y))] < 0, 'Gegner steht in einem Turm');
  }
  assert(g.tot, 'Gegner erreicht den Ausgang');
  assert.strictEqual(s.leben, s.level.start.leben - 1);
  // Verkaufen: Weg wird wieder kurz.
  for (const t of gebaut) assert(s.verkaufe(t).ok);
  for (let i = 0; i < vorher.length; i++) assert(Math.abs(s.wege[0].feld[i] - vorher[i]) < 1e-9, 'Feld wiederhergestellt');
  // Ein neuer Gegner läuft mitten im Lauf um: Bau vor ihm, dann Verkauf.
  const g2 = s.erzeugeGegner('normal', 0, 1);
  g2.hp = g2.maxHp = 1e12;
  laufe(s, 1);
  const r = s.baue('basis', Math.floor(g2.x) + 2, Math.floor(g2.y) - 1);
  assert(r.ok, r.grund);
  const pfadMit = s.pfad(0, g2.zielZelle);
  assert(pfadMit && !pfadMit.some(z => s.belegt[z] >= 0), 'Neuer Weg umgeht den Turm');
  s.verkaufe(r.turm);
  const pfadOhne = s.pfad(0, g2.zielZelle);
  assert(pfadOhne.length <= pfadMit.length, 'Nach Verkauf ist der Weg nicht länger');
  laufe(s, 40);
  assert(g2.tot && s.leben === s.level.start.leben - 2, 'Zweiter Gegner erreicht den Ausgang');
});

test('Flieger ignorieren Türme und fliegen gerade zum Ausgang', () => {
  for (const weg of [0, 1]) {
    const s = neuesSpiel();
    s.zustand = 'läuft'; s.wellenTimer = 1e9; // keine automatischen Wellen
    // Türme mitten auf die Fluglinie (kein Flak, also kein Abschuss möglich ohne Luft-Turm)
    s.baue('kanone', 10, 9); s.baue('kanone', 13, 4);
    const f = s.erzeugeGegner('flieger', weg, 1);
    const x0 = f.x, y0 = f.y, zx = f.zielX, zy = f.zielY;
    const laenge = Math.hypot(zx - x0, zy - y0);
    let zeit = 0, maxAbw = 0;
    while (!f.tot && zeit < 100) {
      s.aktualisiere(1 / 60); zeit += 1 / 60;
      // Abstand zur Geraden Start→Ziel
      const abw = Math.abs((zx - x0) * (y0 - f.y) - (x0 - f.x) * (zy - y0)) / laenge;
      maxAbw = Math.max(maxAbw, abw);
    }
    assert(f.tot, 'Flieger kommt an');
    assert.strictEqual(s.leben, s.level.start.leben - 1);
    assert(maxAbw < 1e-6, 'Abweichung von der Geraden: ' + maxAbw);
    const soll = laenge / CONFIG.gegner.flieger.tempo;
    assert(Math.abs(zeit - soll) < 0.05, `Flugzeit ${zeit.toFixed(2)} statt ${soll.toFixed(2)}`);
    assert(weg === 0 ? zx > x0 && zy === y0 : zy > y0 && zx === x0, 'Richtung stimmt');
  }
});

test('Bewegung hängt nicht von der Bildrate ab', () => {
  const pos = dt => {
    const s = neuesSpiel(); s.zustand = 'läuft'; s.wellenTimer = 1e9; // keine automatischen Wellen
    const g = s.erzeugeGegner('normal', 0, 1);
    for (let k = 0; k < Math.round(3 / dt); k++) s.aktualisiere(dt);
    return [g.x, g.y];
  };
  const a = pos(1 / 30), b = pos(1 / 144);
  assert(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.02, `Abweichung ${a} / ${b}`);
});

test('Ausbau und Verkauf zu 75 %', () => {
  const s = neuesSpiel();
  const t = s.baue('kanone', 4, 4).turm;
  for (let k = 0; k < 4; k++) assert(s.ausbauen(t).ok);
  assert.strictEqual(t.stufe, 4);
  assert.strictEqual(s.ausbauen(t).ok, false);
  const summe = CONFIG.tuerme.kanone.stufen.reduce((a, st) => a + st.kosten, 0);
  assert.strictEqual(t.investiert, summe);
  const vorher = s.geld;
  assert.strictEqual(s.verkaufe(t).wert, Math.floor(summe * 0.75));
  assert.strictEqual(s.geld - vorher, Math.floor(summe * 0.75));
});

test('Simulierte Welle endet ohne Fehler', () => {
  const s = new Spiel(CONFIG, 7);
  // Kleines Labyrinth mit dem Startgeld
  const plaetze = [[5, 7], [5, 13], [9, 9], [9, 11], [13, 6], [17, 12], [21, 9], [24, 13]];
  for (const [x, y] of plaetze) s.baue('basis', x, y);
  assert(s.tuerme.length >= 6, 'Türme gebaut: ' + s.tuerme.length);
  s.starteNaechsteWelle(false);
  const geldVorher = s.geld;
  let schritte = 0;
  while ((s.spawnListe.length || s.gegner.length) && schritte++ < 60 * 120) {
    s.aktualisiere(1 / 60);
    for (const g of s.gegner) assert(Number.isFinite(g.x) && Number.isFinite(g.y), 'Position endlich');
  }
  assert.strictEqual(s.gegner.length, 0, 'Welle ist vorbei');
  const st = s.statistik;
  assert.strictEqual(st.besiegt + st.durchgekommen, CONFIG.gegner.normal.anzahl);
  assert(st.besiegt > 0 && s.geld > geldVorher, 'Geld für besiegte Gegner');
  assert(s.punkte > 0);
});

test('Alle Wellen von Level 2 laufen durch (Boss, Flieger, beide Eingänge)', () => {
  const s = new Spiel(CONFIG, 99);
  s.geld = 1e9;
  for (const [x, y] of [[4, 4], [4, 16], [8, 8], [8, 12], [12, 3], [12, 17], [18, 6], [18, 14], [22, 9], [25, 3], [25, 17]]) {
    const r = s.baue('flak', x, y); assert(r.ok, r.grund);
  }
  for (const [x, y] of [[6, 10], [10, 6], [10, 14], [16, 9], [20, 4], [20, 16], [24, 11]]) {
    for (const typ of ['basis', 'frost', 'kanone', 'stampfer', 'schnell']) { if (s.baue(typ, x, y).ok) break; }
  }
  for (const t of s.tuerme) while (s.ausbauen(t).ok) { /* auf Höchststufe */ }
  const typen = new Set();
  s.starteNaechsteWelle(false);
  let schritte = 0;
  while (s.zustand === 'läuft' && schritte++ < 60 * 60 * 30) {
    s.aktualisiere(1 / 30);
    for (const g of s.gegner) typen.add(g.typ + ':' + g.weg);
  }
  assert(s.zustand === 'gewonnen' || s.zustand === 'verloren', 'Spiel endet: ' + s.zustand);
  assert.strictEqual(s.wellenAnzahl, 30, 'Level 2 hat 30 Wellen');
  assert.strictEqual(s.welle, s.zustand === 'gewonnen' ? 30 : s.welle);
  for (const t of ['boss:0', 'flieger:1', 'gruppe:1', 'immun:0', 'schnell:1']) assert(typen.has(t), 'Typ gesehen: ' + t);
  console.log(`       Ergebnis: ${s.zustand}, Welle ${s.welle}, Leben ${s.leben}, Punkte ${s.punkte}`);
});

test('Leistung: 100 Gegner und 60 Türme', () => {
  const s = new Spiel(CONFIG, 3);
  s.geld = 1e9; s.zustand = 'läuft'; s.wellenTimer = 1e9; // keine automatischen Wellen
  outer: for (let y = 0; y < s.zeilen - 1; y += 2) {
    for (let x = 2; x < s.spalten - 3; x += 3) {
      const typ = Object.keys(CONFIG.tuerme)[s.tuerme.length % 6];
      s.baue(typ, x, y);
      if (s.tuerme.length >= 60) break outer;
    }
  }
  assert(s.tuerme.length >= 50, 'Türme: ' + s.tuerme.length);
  for (let k = 0; k < 100; k++) {
    const g = s.erzeugeGegner(k % 5 === 0 ? 'flieger' : 'normal', k % 2, 30);
    g.hp = g.maxHp = 1e12;
  }
  const t0 = process.hrtime.bigint();
  for (let k = 0; k < 600; k++) s.aktualisiere(1 / 60);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 600;
  console.log(`       ${s.tuerme.length} Türme, ${s.gegner.length} Gegner: ${ms.toFixed(3)} ms Logik pro Bild`);
  assert(ms < 4, 'Logik zu langsam: ' + ms);
});

// ---------------------------------------------------------------------
// Level und Karten
// ---------------------------------------------------------------------
test('Kartenformat aller Level', () => {
  assert(CONFIG.level.length >= 1);
  for (const l of CONFIG.level) {
    assert.strictEqual(l.karte.length, 22, l.id + ': Zeilen');
    l.karte.forEach((z, y) => {
      assert.strictEqual(z.length, 30, `${l.id}: Zeile ${y} Länge`);
      assert(/^[.#~ABCabc]+$/.test(z), `${l.id}: Zeile ${y} Zeichen`);
      [...z].forEach((ch, x) => {
        if (/[ABCabc]/.test(ch)) assert(x === 0 || y === 0 || x === 29 || y === 21, `${l.id}: ${ch} bei ${x},${y} nicht am Rand`);
      });
    });
    const k = leseKarte(l.karte, 30, 22);
    assert.strictEqual(k.wege.length, l.wege.length, l.id + ': Anzahl Wege');
    for (const w of k.wege) assert(w.start.length > 0 && w.start.length === w.ziel.length, l.id + ': Ein-/Ausgang gleich groß');
    const s = new Spiel(CONFIG, 1, l.id);
    assert.strictEqual(s.level.id, l.id);
    s.wege.forEach((w, i) => assert(s.pfad(i), `${l.id}: Weg ${i} offen`));
  }
});

test('Level 2 hat die heutigen Ein- und Ausgänge', () => {
  const s = new Spiel(CONFIG, 1, 'kreuzung');
  const zellen = (liste) => [...liste].map(i => zelle(s, i).join(','));
  const reihe = (f) => [0, 1, 2, 3].map(f);
  assert.deepStrictEqual(zellen(s.wege[0].start), reihe(k => `0,${9 + k}`));
  assert.deepStrictEqual(zellen(s.wege[0].ziel), reihe(k => `29,${9 + k}`));
  assert.deepStrictEqual(zellen(s.wege[1].start), reihe(k => `${13 + k},0`));
  assert.deepStrictEqual(zellen(s.wege[1].ziel), reihe(k => `${13 + k},21`));
  assert.strictEqual(s.level.wege[1].abWelle, 6);
  assert.strictEqual(new Spiel(CONFIG, 1).level.id, 'kreuzung', 'Standard-Level');
});

test('leseKarte lehnt ungleiche Ein- und Ausgänge ab', () => {
  const k = testKarte(g => { g[12][29] = '.'; });
  assert.throws(() => leseKarte(k, 30, 22), /gleich viele/);
  assert.throws(() => leseKarte(testKarte(g => { g[5][5] = 'A'; }), 30, 22), /Rand/);
});

test('Fels blockiert Bau und Weg, Sumpf nur Bau', () => {
  const karte = testKarte(g => {
    for (let y = 8; y <= 13; y++) g[y][10] = '#';   // Felswand mit Lücken oben und unten
    for (let y = 0; y < 22; y++) g[y][20] = '~';    // Sumpfstreifen quer über die ganze Karte
  });
  const s = new Spiel(mitLevel({ karte }), 1);
  s.geld = 1e9;
  assert.strictEqual(s.gelaende[s.idx(10, 10)], GELAENDE.FELS);
  assert.strictEqual(s.gelaende[s.idx(20, 10)], GELAENDE.SUMPF);
  assert.strictEqual(s.baue('basis', 9, 10).grund, 'Hier liegt ein Fels');
  assert.strictEqual(s.baue('basis', 19, 3).grund, 'Im Sumpf kann man nicht bauen');
  const p = s.pfad(0);
  assert(p, 'Weg offen');
  assert(!p.some(i => s.gelaende[i] === GELAENDE.FELS), 'Weg meidet Fels');
  assert(p.some(i => s.gelaende[i] === GELAENDE.SUMPF), 'Weg führt durch Sumpf');
});

test('Keine Diagonale durch Felsecken', () => {
  // Zwei Felsen diagonal: (10,10) und (11,11). Weg darf nicht zwischen ihnen hindurch.
  const karte = testKarte(g => { g[10][10] = '#'; g[11][11] = '#'; g[9][11] = '#'; g[12][10] = '#'; });
  const s = new Spiel(mitLevel({ karte }), 1);
  s.zustand = 'läuft'; s.wellenTimer = 1e9;
  for (let y = 0; y < s.zeilen; y++) for (let x = 0; x < s.spalten; x++) {
    const i = s.idx(x, y);
    if (s.istHindernis(i) || s.wege[0].feld[i] === Infinity) continue;
    const n = s.naechsteZelle(i, s.wege[0].feld);
    if (n < 0) continue;
    const [nx, ny] = zelle(s, n);
    assert(!s.istHindernis(n), 'Ziel ist Hindernis');
    if (nx !== x && ny !== y) {
      assert(!s.istHindernis(s.idx(nx, y)) && !s.istHindernis(s.idx(x, ny)), `Ecke geschnitten bei ${x},${y}`);
    }
  }
  for (let k = 0; k < 8; k++) s.erzeugeGegner('schnell', 0, 1).hp = 1e12;
  laufe(s, 15, 1 / 60, () => {
    for (const g of s.gegner) assert(!s.istHindernis(s.idx(Math.floor(g.x), Math.floor(g.y))), 'Gegner im Fels');
  });
});

// ---------------------------------------------------------------------
// Wellen pro Level
// ---------------------------------------------------------------------
// Drei Wege: A links → rechts, B oben → unten, C links oben → unten rechts.
const DREI_WEGE = testKarte(g => {
  for (let x = 13; x <= 16; x++) { g[0][x] = 'B'; g[21][x] = 'b'; }
  for (let y = 1; y <= 4; y++) g[y][0] = 'C';
  for (let x = 25; x <= 28; x++) g[21][x] = 'c';
});
const wellenListe = (n, typ = 'normal') => Array(n).fill(typ);

test('Gegner einer Welle verteilen sich reihum auf aktive Wege', () => {
  const s = new Spiel(mitLevel({
    karte: DREI_WEGE,
    wege: [{ name: 'A', abWelle: 1 }, { name: 'B', abWelle: 6 }, { name: 'C', abWelle: 15 }],
    wellen: { anzahl: 20, liste: wellenListe(20), hpWachstum: 1.1 }
  }), 1);
  assert.deepStrictEqual([...s.aktiveWege(1)], [0]);
  assert.deepStrictEqual([...s.aktiveWege(6)], [0, 1]);
  assert.deepStrictEqual([...s.aktiveWege(15)], [0, 1, 2]);
  assert.deepStrictEqual([...s.wellenInfo(6).wege], [0, 1]);
  for (const nr of [1, 6, 15]) {
    s.welle = nr - 1; s.spawnListe = [];
    s.starteNaechsteWelle(false);
    const aktiv = s.aktiveWege(nr);
    s.spawnListe.forEach((e, k) => assert.strictEqual(e.weg, aktiv[k % aktiv.length], `Welle ${nr}, Gegner ${k}`));
  }
});

test('LP-Wachstum kommt aus dem Level', () => {
  const s = new Spiel(mitLevel({ wellen: { anzahl: 20, liste: wellenListe(20), hpWachstum: 1.2 } }), 1);
  assert.strictEqual(s.wellenInfo(11).hp, Math.round(CONFIG.gegner.normal.hp * Math.pow(1.2, 10)));
  const g = s.erzeugeGegner('normal', 0, 11);
  assert.strictEqual(g.maxHp, s.wellenInfo(11).hp);
});

test('Spiel gewinnt nach der Wellenanzahl des Levels', () => {
  const s = new Spiel(mitLevel({ wellen: { anzahl: 2, liste: wellenListe(2), hpWachstum: 1.1 } }), 1);
  s.leben = 1000;
  assert.strictEqual(s.wellenAnzahl, 2);
  assert.strictEqual(s.wellenInfo(3).endlos, true, 'Welle 3 ist eine Endlos-Welle');
  s.starteNaechsteWelle(false);
  let schritte = 0;
  while (s.zustand === 'läuft' && schritte++ < 60 * 200) s.aktualisiere(1 / 30);
  assert.strictEqual(s.zustand, 'gewonnen');
  assert.strictEqual(s.welle, 2);
});

// ---------------------------------------------------------------------
// Neue Gegner
// ---------------------------------------------------------------------
function ruhigesSpiel() { const s = neuesSpiel(); s.zustand = 'läuft'; s.wellenTimer = 1e9; return s; }
const nahe = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test('Rüstung zieht Schaden ab, Mindestschaden gilt', () => {
  const s = ruhigesSpiel();
  const g = s.erzeugeGegner('gepanzert', 0, 1);
  assert.strictEqual(g.ruestung, 3);
  g.hp = 1000;
  s.schade(g, 10); assert(nahe(g.hp, 993), 'Treffer 10 → 7 Schaden: ' + g.hp);
  s.schade(g, 2); assert(nahe(g.hp, 992.6), 'Treffer 2 → 0,4 Schaden: ' + g.hp);
  assert.strictEqual(s.erzeugeGegner('gepanzert', 0, 11).ruestung, 7);
  assert.strictEqual(s.erzeugeGegner('normal', 0, 11).ruestung, 0);
});

function spalterMitTod(s) {
  const p = s.erzeugeGegner('teiler', 0, 3);
  p.hp = p.maxHp = 1e12; // Kein Turm darf ihn vorher besiegen
  laufe(s, 2.03);        // steht nun zwischen zwei Zellen
  const vorher = { x: p.x, y: p.y, zelle: p.zelle, ziel: p.zielZelle, weg: p.weg };
  p.maxHp = 40;
  const anzahlVorher = s.gegner.length;
  s.schade(p, 1e13);
  const neu = s.gegner.slice(anzahlVorher);
  return { p, vorher, neu };
}

test('Spalter erzeugt 3 Splitter auf demselben Weg', () => {
  const s = ruhigesSpiel();
  const { vorher, neu } = spalterMitTod(s);
  assert.strictEqual(neu.length, 3);
  for (const g of neu) {
    assert.strictEqual(g.typ, 'splitter');
    assert.strictEqual(g.weg, vorher.weg);
    assert.strictEqual(g.maxHp, 10, '25 % von 40');
    assert.strictEqual(g.hp, 10);
    assert.strictEqual(g.zelle, vorher.zelle);
    assert.strictEqual(g.zielZelle, vorher.ziel);
    assert(nahe(g.x, vorher.x) && nahe(g.y, vorher.y), 'Startet an der Stelle des Spalters');
    g.hp = g.maxHp = 1e12;
  }
  // Turm direkt vor den Splittern zwingt sie zum Umweg.
  const [zx, zy] = zelle(s, vorher.ziel);
  const r = s.baue('basis', zx + 2, zy - 1);
  assert(r.ok, r.grund);
  const leben = s.leben;
  let schritte = 0;
  while (neu.some(g => !g.tot) && schritte++ < 60 * 60) {
    s.aktualisiere(1 / 60);
    for (const g of neu) if (!g.tot) assert(!s.istHindernis(s.idx(Math.floor(g.x), Math.floor(g.y))), 'Splitter im Hindernis');
  }
  assert.strictEqual(s.leben, leben - 3, 'Alle Splitter erreichen den Ausgang');
});

test('Splitter teilen sich nicht', () => {
  const s = ruhigesSpiel();
  const { neu } = spalterMitTod(s);
  const vorher = s.gegner.filter(g => !g.tot).length;
  s.schade(neu[0], 1e9);
  assert.strictEqual(s.gegner.filter(g => !g.tot).length, vorher - 1);
});

test('Bauprüfung kennt neue Splitter', () => {
  const s = ruhigesSpiel();
  const { neu } = spalterMitTod(s);
  const [x, y] = zelle(s, neu[0].zielZelle);
  assert.strictEqual(s.pruefeBau('basis', x, y).grund, 'Ein Gegner steht im Weg');
});

test('Heiler heilt Nachbarn, nicht sich selbst, nie über max', () => {
  const s = ruhigesSpiel();
  const stelle = (g, x, y) => { g.x = x; g.y = y; g.betaeubtT = 1e9; return g; };
  const h = stelle(s.erzeugeGegner('heiler', 0, 1), 10.5, 5.5);
  const nah = stelle(s.erzeugeGegner('normal', 0, 1), 12, 5.5);
  const fern = stelle(s.erzeugeGegner('normal', 0, 1), 13.6, 5.5);
  const voll = stelle(s.erzeugeGegner('normal', 0, 1), 11, 5.5);
  const flieger = s.erzeugeGegner('flieger', 0, 1);
  flieger.x = 10.5; flieger.y = 6.5; flieger.tempo = 0;
  for (const g of [h, nah, fern, flieger]) g.hp = g.maxHp / 2;
  laufe(s, 1);
  assert(nahe(nah.hp, nah.maxHp * 0.55, 1e-6 * nah.maxHp), 'Nah: +5 %: ' + nah.hp);
  assert(nahe(flieger.hp, flieger.maxHp * 0.55, 1e-6 * flieger.maxHp), 'Flieger: +5 %');
  assert.strictEqual(fern.hp, fern.maxHp / 2, 'Fern: nichts');
  assert.strictEqual(h.hp, h.maxHp / 2, 'Heiler heilt sich nicht');
  assert.strictEqual(voll.hp, voll.maxHp, 'Volle LP bleiben voll');
});

test('Begleiter-Welle bringt 2 Heiler in der Kolonne mit', () => {
  const s = new Spiel(mitLevel({ wellen: { anzahl: 5, liste: wellenListe(5, 'normal+heiler'), hpWachstum: 1.1 } }), 1);
  const info = s.wellenInfo(1);
  assert.strictEqual(info.typ, 'normal');
  assert.strictEqual(info.anzahl, CONFIG.gegner.normal.anzahl);
  assert.deepStrictEqual({ ...info.begleiter }, { typ: 'heiler', name: CONFIG.gegner.heiler.name, anzahl: 2 });
  s.starteNaechsteWelle(false);
  const typen = [...s.spawnListe].sort((a, b) => a.zeit - b.zeit).map(e => e.typ);
  assert.strictEqual(typen.length, 12);
  assert.deepStrictEqual(typen.map((t, k) => t === 'heiler' ? k : -1).filter(k => k >= 0), [4, 8]);
  assert.strictEqual(s.wellenInfo(1).ruestung, 0);
});

// ---------------------------------------------------------------------
// Endlos-Modus
// ---------------------------------------------------------------------
function gewonnenesSpiel() {
  const s = new Spiel(mitLevel({ wellen: { anzahl: 2, liste: wellenListe(2), hpWachstum: 1.1 } }), 1);
  s.leben = 1000;
  s.starteNaechsteWelle(false);
  let schritte = 0;
  while (s.zustand === 'läuft' && schritte++ < 60 * 200) s.aktualisiere(1 / 30);
  assert.strictEqual(s.zustand, 'gewonnen');
  return s;
}

test('Weiterspielen nach dem Sieg startet weitere Wellen', () => {
  const s = gewonnenesSpiel();
  const punkte = s.punkte;
  const r = s.weiterspielen();
  assert(r.ok, r.grund);
  assert.strictEqual(s.endlos, true);
  assert.strictEqual(s.zustand, 'läuft');
  laufe(s, 1);
  assert.strictEqual(s.zustand, 'läuft', 'Kein zweiter Sieg');
  assert.strictEqual(s.punkte, punkte, 'Kein zweiter Leben-Bonus');
  laufe(s, CONFIG.wellen.abstand);
  assert.strictEqual(s.welle, 3);
  assert(s.starteNaechsteWelle(true).ok, 'Frühstart geht auch endlos');
  assert.strictEqual(s.welle, 4);
  s.leben = 1;
  let schritte = 0;
  while (s.zustand === 'läuft' && schritte++ < 60 * 200) s.aktualisiere(1 / 30);
  assert.strictEqual(s.zustand, 'verloren');
});

test('Weiterspielen geht nur nach dem Sieg', () => {
  const s = neuesSpiel();
  assert.strictEqual(s.weiterspielen().ok, false);
  assert.strictEqual(s.endlos, false);
});

test('Endlos-Wellentypen sind reproduzierbar', () => {
  const a = new Spiel(CONFIG, 5, 'kreuzung'), b = new Spiel(CONFIG, 5, 'kreuzung'), c = new Spiel(CONFIG, 6, 'kreuzung');
  const erlaubt = new Set(a.level.wellen.liste.filter(e => e !== 'boss'));
  let anders = false;
  for (let nr = 31; nr <= 80; nr++) {
    const t = a.wellenTyp(nr);
    assert.strictEqual(t, b.wellenTyp(nr), 'Welle ' + nr);
    if (nr % 10 === 0) assert.strictEqual(t, 'boss');
    else assert(erlaubt.has(t), `Welle ${nr}: ${t}`);
    if (t !== c.wellenTyp(nr)) anders = true;
  }
  assert(anders, 'Anderer Seed, andere Folge');
});

test('wellenInfo zeigt Endlos-Wellen', () => {
  const s = new Spiel(CONFIG, 5, 'kreuzung');
  const i = s.wellenInfo(s.wellenAnzahl + 5);
  assert(i, 'Info vorhanden');
  assert.strictEqual(i.endlos, true);
  assert.strictEqual(s.wellenInfo(1).endlos, false);
});

// ---------------------------------------------------------------------
// Die fünf Level
// ---------------------------------------------------------------------
const LEVEL_IDS = ['pfad', 'kreuzung', 'felsental', 'sumpf', 'dreizack'];

test('Die fünf Level haben die Werte der Spec', () => {
  assert.deepStrictEqual([...CONFIG.level.map(l => l.id)], LEVEL_IDS);
  const soll = {
    pfad: [20, 1.10, 80, 20, 1], kreuzung: [30, 1.10, 60, 20, 2], felsental: [40, 1.09, 70, 20, 2],
    sumpf: [50, 1.08, 80, 20, 2], dreizack: [60, 1.07, 100, 25, 3]
  };
  for (const l of CONFIG.level) {
    const [anzahl, wachstum, geld, leben, wege] = soll[l.id];
    assert.strictEqual(l.wellen.anzahl, anzahl, l.id);
    assert.strictEqual(l.wellen.liste.length, anzahl, l.id + ': Listenlänge');
    assert.strictEqual(l.wellen.hpWachstum, wachstum, l.id);
    assert.deepStrictEqual([l.start.geld, l.start.leben], [geld, leben], l.id);
    assert.strictEqual(l.wege.length, wege, l.id + ': Wege');
    for (const e of l.wellen.liste) {
      const [typ, begl] = e.split('+');
      assert(CONFIG.gegner[typ] && !CONFIG.gegner[typ].nachkomme, `${l.id}: Typ ${typ}`);
      if (begl) assert(CONFIG.gegner[begl].begleitAnzahl, `${l.id}: Begleiter ${begl}`);
    }
  }
  const dz = CONFIG.level.find(l => l.id === 'dreizack');
  assert.deepStrictEqual([...dz.wege.map(w => w.abWelle)], [1, 6, 15]);
  const sumpf = new Spiel(CONFIG, 1, 'sumpf'), fels = new Spiel(CONFIG, 1, 'felsental');
  assert([...sumpf.gelaende].some(v => v === GELAENDE.SUMPF), 'Sumpf-Level hat Sumpf');
  assert([...fels.gelaende].some(v => v === GELAENDE.FELS), 'Felsental hat Felsen');
  assert(![...new Spiel(CONFIG, 1, 'pfad').gelaende].some(v => v), 'Level 1 ohne Blöcke');
});

test('Neue Gegner erscheinen früh im Level', () => {
  const erste = (id, pruef) => CONFIG.level.find(l => l.id === id).wellen.liste.findIndex(pruef) + 1;
  assert.strictEqual(erste('pfad', e => !['normal', 'schnell', 'gruppe', 'boss'].includes(e)), 0, 'Level 1 nur Grundtypen');
  for (const [id, pruef] of [['felsental', e => e.startsWith('gepanzert')], ['sumpf', e => e.startsWith('teiler')],
    ['dreizack', e => e.endsWith('+heiler')]]) {
    const nr = erste(id, pruef);
    assert(nr >= 1 && nr <= 5, `${id}: erster neuer Typ in Welle ${nr}`);
  }
});

// Baut ein dichtes, voll ausgebautes Raster: abwechselnd Flak und Bodentürme.
function starkerAufbau(s) {
  s.geld = 1e9;
  const boden = ['kanone', 'basis', 'frost', 'stampfer', 'schnell'];
  let k = 0;
  for (let y = 1; y < s.zeilen - 2; y += 3) {
    for (let x = 2; x < s.spalten - 3; x += 3) {
      const typ = k % 2 ? 'flak' : boden[(k >> 1) % boden.length];
      if (s.baue(typ, x, y).ok) k++;
    }
  }
  for (const t of s.tuerme) while (s.ausbauen(t).ok) { /* Höchststufe */ }
}

test('Jedes Level läuft durch (starker Aufbau gewinnt)', () => {
  for (const id of LEVEL_IDS) {
    const s = new Spiel(CONFIG, 11, id);
    starkerAufbau(s);
    assert(s.tuerme.length >= 30, `${id}: nur ${s.tuerme.length} Türme`);
    const typen = new Set();
    s.starteNaechsteWelle(false);
    let schritte = 0;
    while (s.zustand === 'läuft' && schritte++ < 30 * 60 * 40) {
      s.aktualisiere(1 / 30);
      for (const g of s.gegner) typen.add(g.typ);
      // Welle leer: nächste sofort starten, das spart Rechenzeit.
      if (!s.gegner.length && !s.spawnListe.length && s.welle < s.wellenAnzahl) s.starteNaechsteWelle(true);
    }
    console.log(`       ${id}: ${s.zustand}, Welle ${s.welle}/${s.wellenAnzahl}, Leben ${s.leben}/${s.level.start.leben}, ${s.tuerme.length} Türme`);
    assert.strictEqual(s.zustand, 'gewonnen', id);
    const neu = { felsental: 'gepanzert', sumpf: 'splitter', dreizack: 'heiler' }[id];
    if (neu) assert(typen.has(neu), `${id}: ${neu} gesehen`);
  }
});

test('Leistung: Dreizack mit 3 Wegen und Splittern', () => {
  const s = new Spiel(CONFIG, 3, 'dreizack');
  starkerAufbau(s);
  s.zustand = 'läuft'; s.wellenTimer = 1e9;
  for (let k = 0; k < 100; k++) {
    const g = s.erzeugeGegner(['flieger', 'normal', 'teiler', 'heiler', 'gepanzert'][k % 5], k % 3, 40);
    g.hp = g.maxHp = 1e12;
  }
  const t0 = process.hrtime.bigint();
  for (let k = 0; k < 600; k++) s.aktualisiere(1 / 60);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 600;
  console.log(`       ${s.tuerme.length} Türme, ${s.gegner.length} Gegner: ${ms.toFixed(3)} ms Logik pro Bild`);
  assert(ms < 4, 'Logik zu langsam: ' + ms);
});

console.log(`\n${bestanden} bestanden, ${fehler} fehlgeschlagen`);
process.exit(fehler ? 1 : 0);
