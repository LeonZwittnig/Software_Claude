# Level für Labyrinth-Wacht – Design

Stand: 2026-12-17

## Absicht

Das Spiel hat heute eine Karte mit zwei Wegen und 40 Wellen. Der Spieler will
mehr Abwechslung: mehrere Level mit steigender Schwierigkeit, feste Hindernisse
auf der Karte und neue Gegner. Level 1 dient als Einstieg mit nur einem Weg.
Level 2 ist die heutige Karte. Die Level danach machen die Karte interessanter.

## Ziele

- 5 Level. Alle sind sofort frei wählbar.
- Level-Menü vor dem Spiel und jederzeit über einen Knopf „Level wählen“.
- Jedes Level legt fest: Karte, Wege, Wellenanzahl, Wellenliste, Startgeld,
  Leben, LP-Wachstum.
- Wellenanzahl: Level 1 = 20, Level 2 = 30, Level 3 = 40, Level 4 = 50, Level 5 = 60.
- Feste Blöcke: **Fels** (kein Bau, kein Durchgang für Bodengegner, Flieger
  fliegen darüber) und **Sumpf** (kein Bau, Bodengegner laufen darüber).
- Drei neue Gegnertypen: **Gepanzert**, **Teiler**, **Heiler**.
- Nach der letzten Welle: Sieg-Anzeige mit der Frage „Weiterspielen?“.
  Ja = Endlos-Modus ohne Wellen-Ende.
- Bestwerte pro Level (höchste Welle, meiste Punkte) im Browser speichern.

## Keine Ziele

- Kein Freischalten von Leveln, keine Sterne.
- Keine Kartenvorschau im Menü.
- Kein Level-Editor im Spiel.
- Kein Tarner-Gegner, keine Bonusfelder.
- Keine allgemein gemischten Wellen. Einzige Ausnahme: Heiler als Begleiter.

## Anti-Ziele (wäre ein Fehlschlag, auch wenn es technisch läuft)

- Ein Level ist mit gutem Spiel nicht zu gewinnen (LP wachsen zu schnell).
- Level 2 fühlt sich anders an als das heutige Spiel (andere Karte, andere Wege).
- Das Spiel funktioniert am Handy schlechter als heute (Menü nicht bedienbar,
  Spielfeld kleiner).
- Bestwerte gehen bei einem Update der App verloren.

## Rahmen

- Alles bleibt in `index.html`. Die Spiellogik bleibt im Block
  `<script id="spiel-logik">` ohne DOM-Zugriff, damit die Node-Tests sie laden.
- Raster bleibt in allen Leveln 30 × 22 Felder. Die Handy-Darstellung bleibt so.
- `sw.js`: `VERSION` erhöhen, damit installierte Apps die neue Version laden.
- Node.js ist auf dem Rechner des Spielers nicht installiert. Die Tests müssen
  trotzdem laufbar sein (z. B. über die Node-Laufzeit von VS Code mit
  `ELECTRON_RUN_AS_NODE=1`, sonst Node installieren).

## Ansätze

| Ansatz | Bewertung |
|---|---|
| **A: Level in `CONFIG.level`, Karte als Textbild** | **Gewählt.** Karte im Code sichtbar, Eingänge und Ausgänge stehen direkt in der Karte, Tests prüfen jedes Level ohne Umbau. |
| B: Level in `CONFIG.level`, Hindernisse als Koordinatenlisten | Kürzer, aber Karte nicht sichtbar, Fehler fallen spät auf. |
| C: Eigene Datei `level.js` | Tests, `sw.js` und Öffnen per Doppelklick brauchen Umbau. Kein Gewinn bei 5 Leveln. |

Der Spieler hat die Technik an Claude übergeben. Claude hat A gewählt.

## Entscheidungen des Spielers

- 5 Level, alle frei wählbar.
- Wellen 20 / 30 / 40 / 50 / 60.
- Am Level-Ende fragen, ob es weitergeht. Danach endlos.
- Neue Gegner: Teiler, Heiler, Gepanzert.
- Blöcke: Fels und Sumpf (Bauverbot).
- Endlos: zufälliger Typ, immer stärker.
- Extras: Bestwerte speichern, Startgeld und Leben je Level.
- Level-Übersicht (Tabelle unten), Reihenfolge der neuen Gegner und
  Heiler-Begleiter hat der Spieler bestätigt.

## Level-Übersicht

| Nr. | Name | Karte | Wellen | Gegnertypen |
|---|---|---|---|---|
| 1 | Der Pfad | 1 Weg links → rechts (Zeilen 9–12), keine Blöcke | 20 | Läufer, Flitzer, Schwarm, Boss |
| 2 | Kreuzung | heutige Karte, exakt gleiche Ein- und Ausgänge | 30 | + Panzerkäfer, Segler |
| 3 | Felsental | 2 Wege wie Level 2 + mehrere Felsgruppen | 40 | + Gepanzert |
| 4 | Sumpf | 2 Wege + Felsen + Sumpffläche in der Mitte | 50 | + Teiler |
| 5 | Dreizack | 3 Wege + Felsen + Sumpf | 60 | + Heiler (als Begleiter), alle Typen |

Jede 10. Welle ist eine Boss-Welle, wie heute.

## Kartenformat

Jedes Level hat `karte`: ein Feld aus 22 Texten mit je 30 Zeichen.

| Zeichen | Bedeutung |
|---|---|
| `.` | frei |
| `#` | Fels |
| `~` | Sumpf |
| `A`, `B`, `C` | Eingang von Weg 0, 1, 2 |
| `a`, `b`, `c` | Ausgang von Weg 0, 1, 2 |

Regeln, die ein Test für jedes Level prüft:

- Genau 22 Zeilen mit je 30 Zeichen, nur erlaubte Zeichen.
- Ein- und Ausgänge liegen am Rand.
- Jeder Weg hat gleich viele Eingangs- und Ausgangsfelder (Flieger fliegen von
  Eingangsfeld k zu Ausgangsfeld k, gezählt in Lesereihenfolge).
- Am Start sind alle Wege offen.

Level 2 ergibt exakt die heutigen Wege: Eingang links Zeilen 9–12, Ausgang
rechts Zeilen 9–12, Eingang oben Spalten 13–16, Ausgang unten Spalten 13–16.

Jeder Weg hat zusätzlich `abWelle` (ab dieser Welle kommen Bodengegner auch aus
diesem Eingang). Heute: Weg 1 ab Welle 6. Mehrere aktive Wege bekommen die
Gegner einer Welle reihum, wie heute `k % 2`. Flieger nutzen dieselbe Verteilung.

Für Level 5 schlägt Claude vor: Weg A links → rechts (Mitte), Weg B oben → unten
(Mitte), Weg C links oben → unten rechts. Ein- und Ausgänge dürfen sich nicht
überlappen. Weg B ab Welle 6, Weg C ab Welle 15.

## Felsen und Sumpf in der Logik

- Fels: in der Wegsuche nicht frei (wie ein Turm). Bauen verboten mit Grund
  „Hier liegt ein Fels“. Auch `naechsteZelle` und die Eck-Regel müssen Fels als
  Hindernis werten, nicht nur Türme.
- Sumpf: in der Wegsuche frei. Bauen verboten mit Grund „Im Sumpf kann man
  nicht bauen“.
- Ein- und Ausgänge: Bauen verboten wie heute.

## Neue Gegner

Startwerte. Der Bauer stimmt sie über die Tests ab.

| Typ | Name | Eigenschaft |
|---|---|---|
| `gepanzert` | Ritter | Rüstung zieht von jedem Treffer einen festen Wert ab. Mindestschaden 20 % des Treffers. Rüstung wächst mit der Welle (Start 3, +0,4 pro Welle). Gilt für Geschosse, Flächenschaden und Rammbock. |
| `teiler` | Spalter | Bodengegner. Beim Tod entstehen 3 Splitter an seiner Stelle. Sie laufen auf demselben Weg weiter. |
| `splitter` | Splitter | Nur als Nachkomme, nie in Wellenlisten. Klein, schnell (ca. 2,6), LP = 25 % der maximalen LP des Spalters. Kopfgeld 1. |
| `heiler` | Heiler | Bodengegner. Heilt alle anderen Gegner (Boden und Luft) im Umkreis von 2 Feldern um 5 % ihrer maximalen LP pro Sekunde. Heilt sich nicht selbst. Kommt nur als Begleiter. |

Rüstung und Heilung erscheinen in der Wellenvorschau als Merkmal.

### Heiler als Begleiter

Ein Eintrag der Wellenliste ist entweder ein Typ (`'normal'`) oder ein Typ mit
Begleitern (`'normal+heiler'`). Bei Begleitern kommen 2 Heiler dazu, gleichmäßig
in der Kolonne verteilt. Die Vorschau zeigt „+ 2 Heiler“.

## Wellen

- Jedes Level hat eine eigene `liste`. Länge = Wellenanzahl. Boss-Wellen setzt
  `bossAlle: 10` automatisch.
- Level 2 nutzt die ersten 30 Einträge der heutigen Liste.
- Ein neuer Typ erscheint zum ersten Mal früh im Level (ca. Welle 3–5), damit
  der Spieler ihn kennenlernt, bevor die LP hoch sind.
- LP-Wachstum je Level (Startwerte): L1 1,10 · L2 1,10 · L3 1,09 · L4 1,08 · L5 1,07.
  Kopfgeld-Wachstum bleibt 1,05.
- Startgeld und Leben je Level (Startwerte): L1 80/20 · L2 60/20 · L3 70/20 ·
  L4 80/20 · L5 100/25.

## Endlos-Modus

- Nach der letzten Welle, wenn alle Gegner weg sind: Zustand „gewonnen“.
  Leben-Bonus wird wie heute gutgeschrieben.
- Über dem Spielfeld erscheint eine Anzeige mit „Gewonnen!“, Punkten und drei
  Knöpfen: „Weiterspielen“, „Nochmal“, „Level wählen“.
- „Weiterspielen“: Das Spiel läuft im selben Zustand weiter (Türme, Geld,
  Punkte bleiben). Wellen haben kein Ende mehr. Die Statusanzeige zeigt
  „Welle 23 (endlos)“ statt „23/20“.
- Wellentyp im Endlos-Modus: jede 10. Welle Boss. Sonst ein Typ aus allen Typen
  dieses Levels (ohne Boss, ohne Splitter). Die Wahl ist eine reine Funktion aus
  Seed und Wellennummer, damit die Vorschau die nächsten 6 Wellen zeigen kann
  und gleiche Seeds gleiche Folgen ergeben. Im Level 5 dürfen Begleiter auch im
  Endlos-Modus vorkommen.
- LP wachsen mit demselben Faktor des Levels weiter.
- Kein zweiter Leben-Bonus. Das Spiel endet nur noch durch „verloren“.

## Level-Menü (Bedienung)

- HTML-Fenster über dem Spielfeld (nicht auf das Canvas gezeichnet), damit
  Maus und Finger es sicher treffen.
- Erscheint beim Öffnen des Spiels und über den Knopf „Level wählen“ in der
  Seitenleiste. Taste `L` öffnet es auch.
- Ein Eintrag pro Level: Nummer, Name, Wellenanzahl, kurze Beschreibung,
  Bestwert („Best: Welle 12 · 1 020 Punkte“ oder „Noch nicht gespielt“).
- Während eine Runde läuft: Das Spiel pausiert, solange das Menü offen ist.
  Ein Levelwechsel verlangt eine Bestätigung wie der heutige Neustart
  (zweimal drücken innerhalb von 3 s). Schließen ohne Wahl setzt das Spiel fort.
- „Neustart“ startet das aktuelle Level neu.
- Das Fenster muss hochkant am Handy ganz sichtbar und scrollbar sein.

## Darstellung

- Hintergrund wird bei jedem Levelwechsel neu gezeichnet.
- Fels: dunkelgraue Steinform je Feld. Sumpf: dunkles Grünbraun mit Muster.
  Beides muss auf kleinem Handy-Bildschirm klar unterscheidbar sein.
- „EIN“/„AUS“-Beschriftung allgemein für jeden Weg, ausgerichtet nach dem Rand.
- Wegfarben für 3 Wege (heute 2: gelb, blau; dazu eine dritte).
- Splitter, Heiler und Ritter bekommen eigene Formen. Heiler zeigt beim Heilen
  einen kurzen grünen Ring.
- Texte, die heute „beide Wege“ / „Eingang links“ sagen, werden allgemein
  („Alle Wege müssen offen bleiben“, „2 Eingänge“).
- Titel oder Statusbox zeigt den Levelnamen.

## Bestwerte

- Gespeichert in `localStorage` unter `labyrinth-wacht.bestwerte`:
  `{ "<level-id>": { "welle": 12, "punkte": 1020 } }`.
- Aktualisiert bei Spielende („verloren“), bei Sieg, beim Levelwechsel, beim
  Neustart und wenn die Seite versteckt wird. Jeder Wert einzeln: höhere Welle
  und höhere Punkte werden getrennt übernommen.
- Fehlt `localStorage` oder wirft es Fehler: Spiel läuft weiter ohne Bestwerte.
- Der Schlüssel hängt nicht an der App-Version. Updates löschen nichts.

## Tests

Bestehende Tests laufen gegen Level 2 weiter (gleiche Karte). Der Test „Alle 40
Wellen“ wird zu „Jedes Level läuft durch“. Neue Tests:

- Kartenformat jedes Levels (Regeln oben).
- Level 2 hat exakt die heutigen Ein- und Ausgangsfelder.
- Fels blockiert Bau und Weg. Sumpf blockiert Bau, Weg führt hindurch.
- Gegner betreten nie Fels oder Turm.
- Rüstung reduziert Schaden, Mindestschaden gilt.
- Teiler erzeugt beim Tod 3 Splitter auf demselben Weg.
- Heiler heilt Nachbarn, nicht sich selbst, nie über maximale LP.
- Begleiter-Welle erzeugt die richtige Anzahl Gegner.
- Nach dem Sieg: Weiterspielen startet weitere Wellen. Endlos-Typen sind bei
  gleichem Seed gleich.
- Jedes Level: starker Testaufbau gewinnt alle Wellen (Balance-Wächter).
- Leistung mit 3 Wegen und Splittern bleibt unter der heutigen Grenze.

## Dem Bauer überlassen

- Genaue Karten von Level 1, 3, 4, 5 innerhalb der Regeln oben.
- Genaue Wellenlisten innerhalb der Regeln oben.
- Feinabstimmung aller Zahlenwerte.
- Formen und Farben der neuen Gegner und Blöcke.
