/** Ziele als Leitfaden durch das Überleben. `needs` = Ziel, das davor sinnvoll ist. */
export interface GoalDef {
  id: string;
  name: string;
  info: string;
  /** Item-Schlüssel für das Symbol. */
  icon: string;
  needs?: string;
  /** false: nur im Spiel (Toki erlaubt höchstens 30 Erfolge). */
  toki?: false;
}

export const GOALS: readonly GoalDef[] = [
  { id: 'holz', name: 'Frisches Holz', info: 'Fälle einen Baum.', icon: 'eichenstamm' },
  { id: 'werktisch', name: 'Werkstatt', info: 'Stelle einen Werktisch her.', icon: 'werktisch', needs: 'holz' },
  { id: 'spitzhacke', name: 'Erstes Werkzeug', info: 'Stelle eine Spitzhacke her.', icon: 'holz_spitzhacke', needs: 'werktisch' },
  { id: 'stein', name: 'Steinzeit', info: 'Stelle eine Steinspitzhacke her.', icon: 'stein_spitzhacke', needs: 'spitzhacke' },
  { id: 'licht', name: 'Es werde Licht', info: 'Stelle Fackeln her.', icon: 'fackel', needs: 'spitzhacke' },
  { id: 'schmelze', name: 'Heisses Eisen', info: 'Schmelze Eisenerz zu einem Barren.', icon: 'eisenbarren', needs: 'stein' },
  { id: 'eisen', name: 'Eiserner Wille', info: 'Stelle eine Eisenspitzhacke her.', icon: 'eisen_spitzhacke', needs: 'schmelze' },
  { id: 'lumit', name: 'Violettes Funkeln', info: 'Finde Lumit.', icon: 'lumit', needs: 'eisen' },
  { id: 'ruestung', name: 'Gut gepanzert', info: 'Trage eine volle Rüstung.', icon: 'eisen_brustpanzer', needs: 'schmelze' },
  { id: 'glutglas', name: 'Feuer und Wasser', info: 'Baue Glutglas ab.', icon: 'glutglas', needs: 'lumit' },
  { id: 'bett', name: 'Süsse Träume', info: 'Verschlafe eine Nacht im Bett.', icon: 'bett', needs: 'holz' },
  { id: 'acker', name: 'Grüner Daumen', info: 'Bestelle einen Acker mit der Hacke.', icon: 'holz_hacke', needs: 'werktisch' },
  { id: 'brot', name: 'Frisch gebacken', info: 'Stelle Brot her.', icon: 'brot', needs: 'acker' },
  { id: 'zucht', name: 'Nachwuchs', info: 'Züchte zwei Tiere.', icon: 'weizengarbe', needs: 'acker' },
  { id: 'schur', name: 'Neuer Schnitt', info: 'Schere einen Wollbock.', icon: 'schere', needs: 'schmelze' },
  { id: 'melken', name: 'Frische Milch', info: 'Melke ein Hornrind.', icon: 'milcheimer', needs: 'schmelze' },
  { id: 'kampf', name: 'Nachtwache', info: 'Besiege eine feindliche Kreatur.', icon: 'holz_schwert' },
  { id: 'bogen', name: 'Auf Distanz', info: 'Triff eine Kreatur mit einem Pfeil.', icon: 'bogen', needs: 'kampf' },
  { id: 'sporling', name: 'Entschärft', info: 'Besiege einen Sporling, bevor er platzt.', icon: 'sporenpulver', needs: 'kampf' },
  { id: 'runen', name: 'Runenkundig', info: 'Versieh ein Item mit Runen.', icon: 'runentisch', needs: 'lumit' },
  { id: 'dorf', name: 'Gute Nachbarn', info: 'Finde ein Dorf.', icon: 'laterne' },
  { id: 'handel', name: 'Handelseinig', info: 'Schliesse einen Handel ab.', icon: 'goldmuenze', needs: 'dorf' },
  { id: 'schatz', name: 'Schatzsucher', info: 'Öffne eine Schatztruhe.', icon: 'goldbarren' },
  { id: 'hueter', name: 'Fels in der Brandung', info: 'Besiege einen Steinhüter.', icon: 'lumit_schwert', needs: 'schatz' },
  { id: 'glimm', name: 'Es werde Glimm', info: 'Bringe eine Glimmlampe zum Leuchten.', icon: 'glimmlampe', needs: 'eisen' },
  { id: 'stoesser', name: 'Unter Hochdruck', info: 'Lass einen Stösser einen Block verschieben.', icon: 'stoesser', needs: 'glimm' },
  { id: 'kahn', name: 'Leinen los', info: 'Steige in einen Kahn.', icon: 'kahn', needs: 'werktisch' },
  { id: 'angeln', name: 'Petri Heil', info: 'Zieh mit der Angel etwas aus dem Wasser.', icon: 'angel', needs: 'werktisch' },
  { id: 'schild', name: 'Standhaft', info: 'Halte einen Treffer mit dem Schild auf.', icon: 'rundschild', needs: 'schmelze', toki: false },
  { id: 'elixier', name: 'Kräuterkunde', info: 'Braue im Kräuterkessel ein Elixier.', icon: 'elixier_eile', needs: 'schmelze', toki: false },
  { id: 'bauplan', name: 'Architektur', info: 'Baue etwas mit einem Bauplan nach.', icon: 'bauplan', needs: 'eisen', toki: false },
  { id: 'fuchs', name: 'Freund auf vier Pfoten', info: 'Zähme einen Moosfuchs mit Waldbeeren.', icon: 'waldbeeren', needs: 'holz', toki: false },
  { id: 'sternenbrocken', name: 'Vom Himmel gefallen', info: 'Baue einen Sternenbrocken ab, solange er noch glüht.', icon: 'sternenbrocken', needs: 'eisen', toki: false },
  { id: 'irrlicht', name: 'Dem Licht nach', info: 'Folge an einem Nebelmorgen einem Irrlicht bis zu seinem Versteck.', icon: 'fundstelle', needs: 'holz', toki: false },
  { id: 'sirup', name: 'Flüssiges Gold', info: 'Zapfe mit einer Glasflasche einen Ahornstamm an.', icon: 'ahornsirup', needs: 'holz', toki: false },
  { id: 'geysir', name: 'Im Aufwind', info: 'Lass dich von einem Geysir in die Höhe tragen.', icon: 'geysir', needs: 'holz', toki: false },
  { id: 'kraemer', name: 'Laufkundschaft', info: 'Handle mit dem Wanderkrämer.', icon: 'wundertuete', needs: 'holz', toki: false },
  { id: 'ansturm', name: 'Dorfwache', info: 'Verteidige ein Dorf gegen einen Nachtansturm.', icon: 'vogthorn', needs: 'auftrag', toki: false },
  { id: 'seil', name: 'Der Haken sitzt', info: 'Wirf ein Kletterseil an eine Wand oder Kante.', icon: 'kletterseil', needs: 'eisen', toki: false },
  { id: 'seilrutsche', name: 'Freie Sicht', info: 'Rutsche 40 Blöcke am Stück an einem Seil.', icon: 'seilrolle', needs: 'seil', toki: false },
  { id: 'fischkenner', name: 'Fischkenner', info: 'Fange sechs verschiedene Fischarten.', icon: 'schlammwels', needs: 'angeln', toki: false },
  { id: 'bartkoenig', name: 'Der Alte vom Fluss', info: 'Fange den Bartkönig. Er beisst nur bei Sonnenaufgang.', icon: 'bartkoenig', needs: 'fischkenner', toki: false },
  { id: 'kochen', name: 'Mahlzeit!', info: 'Koche an einer Kochstelle ein eigenes Gericht.', icon: 'kochstelle', needs: 'schmelze', toki: false },
  { id: 'festmahl', name: 'Sternekoch', info: 'Koche ein Festmahl aus mindestens fünf verschiedenen Zutaten.', icon: 'festmahl', needs: 'kochen', toki: false },
  { id: 'huepfer', name: 'Grosse Sprünge', info: 'Zähme und sattle einen Steppenhüpfer und steig auf.', icon: 'sattel', needs: 'acker', toki: false },
  { id: 'sternwarte', name: 'Sternkunde', info: 'Blicke nachts durch die Linse einer Sternwarte.', icon: 'sternenlinse', needs: 'eisen', toki: false },
  { id: 'sternenrand', name: 'Hinter dem Horizont', info: 'Wecke eine Sternenlinse in klarer Nacht mit Lumit und reise zum Sternenrand.', icon: 'sternglas', needs: 'sternwarte', toki: false },
  { id: 'fahlmotte', name: 'Lichtbringer', info: 'Besiege die Fahlmotte am Sternenrand.', icon: 'lichtherz', needs: 'sternenrand' },
  { id: 'auftrag', name: 'Auf dich ist Verlass', info: 'Erledige einen Auftrag für einen Siedler.', icon: 'lageskizze', needs: 'dorf', toki: false },
  { id: 'ehrengast', name: 'Ehrengast', info: 'Erreiche in einem Dorf das höchste Ansehen.', icon: 'dorfglocke', needs: 'auftrag', toki: false },
  { id: 'lore', name: 'Freie Fahrt', info: 'Fahre in einer Lore 60 Blöcke weit.', icon: 'lore', needs: 'eisen', toki: false },
  { id: 'grotte', name: 'Eine andere Welt', info: 'Finde eine Moosgrotte, Kristallgrotte oder Tropfsteinhöhle.', icon: 'grottenmoos', needs: 'stein', toki: false },
  { id: 'grottling', name: 'Höhlenfreund', info: 'Füttere einen Grottling mit Leuchtbeeren.', icon: 'leuchtbeere', needs: 'grotte', toki: false },
  { id: 'lauscher', name: 'Auf leisen Sohlen', info: 'Besiege einen Lauscher.', icon: 'lauscherfell', needs: 'grotte', toki: false },
  { id: 'werkstatt', name: 'Alte Meister', info: 'Löse alle Rätsel der Versunkenen Werkstatt und erreiche die Schatzkammer.', icon: 'grubenhelm', needs: 'glimm', toki: false },
  { id: 'forscher', name: 'Mit offenen Augen', info: 'Entdecke 40 Einträge fürs Naturkundebuch.', icon: 'fernglas', needs: 'holz', toki: false },
  { id: 'kapitel', name: 'Feldforschung', info: 'Fülle ein ganzes Kapitel im Naturkundebuch.', icon: 'buch', needs: 'forscher', toki: false },
  { id: 'lumitruestung', name: 'Meisterschmied', info: 'Trage eine volle Lumitrüstung.', icon: 'lumit_brustpanzer', needs: 'ruestung' },
];
