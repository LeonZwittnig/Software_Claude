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
const { CONFIG, Spiel } = kontext.TD;

let bestanden = 0, fehler = 0;
function test(name, fn) {
  try { fn(); bestanden++; console.log('  ok   ' + name); }
  catch (e) { fehler++; console.log('  FEHL ' + name + '\n       ' + (e.stack || e)); }
}
function neuesSpiel() { const s = new Spiel(CONFIG, 12345); s.geld = 1e9; return s; }
function laufe(s, sekunden, dt = 1 / 60, jeSchritt) {
  for (let t = 0; t < sekunden; t += dt) { s.aktualisiere(dt); if (jeSchritt) jeSchritt(); }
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
  assert.strictEqual(s.leben, CONFIG.start.leben - 1);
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
  assert(g2.tot && s.leben === CONFIG.start.leben - 2, 'Zweiter Gegner erreicht den Ausgang');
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
    assert.strictEqual(s.leben, CONFIG.start.leben - 1);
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

test('Alle 40 Wellen laufen durch (Boss, Flieger, beide Eingänge)', () => {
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
  assert.strictEqual(s.welle, s.zustand === 'gewonnen' ? 40 : s.welle);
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

console.log(`\n${bestanden} bestanden, ${fehler} fehlgeschlagen`);
process.exit(fehler ? 1 : 0);
