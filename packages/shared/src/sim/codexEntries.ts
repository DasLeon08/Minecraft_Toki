/** Inhalt des Naturkundebuchs: Was es zu entdecken gibt, mit eigenen Texten. */
import { CaveZone } from '../gen/caves';
import { Biome } from '../gen/biomes';
import type { LandmarkKind } from '../gen/landmarks';
import { MobType } from '../mobs/registry';
import type { DishKey } from '../registry/items';
import type { FishId } from './fish';

export type ChapterId = 'kreaturen' | 'pflanzen' | 'gestein' | 'orte' | 'kueche' | 'fische' | 'himmel';

/** Himmelserscheinungen mit eigenem Bild (siehe `ui/skyIcons.ts`). */
export type SkySight = 'regen' | 'gewitter' | 'schnee' | 'regenbogen' | 'vollmond' | 'polarlicht' | 'sternschnuppen' | 'nebel' | 'sandsturm';

export interface CodexEntry {
  id: string;
  chapter: ChapterId;
  name: string;
  /** Beschreibung nach der Entdeckung. */
  text: string;
  /** Hinweis, solange der Eintrag leer ist. */
  hint: string;
  mob?: MobType;
  /** Blockschlüssel (ohne Zustand), an denen man den Eintrag erkennt; der erste dient als Bild. */
  blocks?: readonly string[];
  /** Item-Schlüssel für das Bild, wenn es kein Block ist. */
  icon?: string;
  biome?: Biome;
  cave?: CaveZone;
  landmark?: LandmarkKind;
  sky?: SkySight;
  /** Fischart (siehe `fish.ts`). */
  fish?: FishId;
  /** Wird im Spiel ausdrücklich gemeldet (Dorf, Verlies …). */
  event?: true;
  /** Kommt erst in Welten ab dieser Generator-Version vor. */
  gen?: number;
}

export interface Chapter {
  id: ChapterId;
  name: string;
  intro: string;
  icon: string;
}

export const CHAPTERS: readonly Chapter[] = [
  { id: 'kreaturen', name: 'Kreaturen', intro: 'Schau ein Wesen einen Moment lang ruhig an, und es landet im Buch. Wer es füttert, mit ihm handelt oder gegen es kämpft, erfährt mehr.', icon: 'feder' },
  { id: 'pflanzen', name: 'Pflanzen', intro: 'Alles, was wächst. Ansehen genügt, abbauen geht auch.', icon: 'sonnenkelch' },
  { id: 'gestein', name: 'Gestein', intro: 'Was unter deinen Füssen liegt, von Lehm bis Lumit.', icon: 'kohleerz' },
  { id: 'orte', name: 'Orte', intro: 'Landschaften und Bauwerke, die du betreten hast.', icon: 'kompass' },
  { id: 'fische', name: 'Fische', intro: 'Jede Art hat ihren Ort und ihre Zeit. Zieh die Angel ein, sobald der Schwimmer untertaucht: Wer schnell ist, fängt die Grossen.', icon: 'goldbarsch_roh' },
  { id: 'himmel', name: 'Himmel', intro: 'Wetter und seltene Erscheinungen. Sei draussen, wenn es passiert.', icon: 'sternsplitter' },
  { id: 'kueche', name: 'Küche', intro: 'Wirf an einer Kochstelle Zutaten in den Topf und schöpfe mit einer Schale. Was hineinkommt, bestimmt das Gericht.', icon: 'kochstelle' },
];

const mob = (type: MobType, id: string, name: string, hint: string, text: string, gen?: number): CodexEntry => ({ id: `k:${id}`, chapter: 'kreaturen', name, mob: type, hint, text, gen });
const plant = (id: string, name: string, blocks: string[], hint: string, text: string, gen?: number): CodexEntry => ({ id: `p:${id}`, chapter: 'pflanzen', name, blocks, hint, text, gen });
const rock = (id: string, name: string, blocks: string[], hint: string, text: string, gen?: number): CodexEntry => ({ id: `g:${id}`, chapter: 'gestein', name, blocks, hint, text, gen });
const fish = (id: FishId, name: string, icon: string, hint: string, text: string, gen?: number): CodexEntry => ({ id: `f:${id}`, chapter: 'fische', name, icon, fish: id, hint, text, gen });
const sight = (id: SkySight, name: string, hint: string, text: string): CodexEntry => ({ id: `h:${id}`, chapter: 'himmel', name, sky: id, hint, text });
const dish = (id: DishKey, name: string, hint: string, text: string): CodexEntry => ({ id: `e:${id}`, chapter: 'kueche', name, icon: id, hint, text });
const place = (id: string, name: string, icon: string, hint: string, text: string, where: Partial<CodexEntry>): CodexEntry => ({ id: `o:${id}`, chapter: 'orte', name, icon, hint, text, ...where });

export const CODEX: readonly CodexEntry[] = [
  // --- Kreaturen -----------------------------------------------------------
  mob(MobType.Wollbock, 'wollbock', 'Wollbock', 'Grast auf Wiesen und in Hügeln.', 'Ein gemütlicher Wiederkäuer mit gerollten Hörnern. Nach der Schur steht er etwas beleidigt herum, frisst Gras, und bald ist die Wolle wieder da.'),
  mob(MobType.Grunzel, 'grunzel', 'Grunzel', 'Wühlt in Wäldern und Hainen.', 'Auf seinem Rücken wächst Moos, weil er selten lange genug stillsteht, um sauber zu werden. Für eine Karotte vergisst er jeden Streit.'),
  mob(MobType.Hornrind, 'hornrind', 'Hornrind', 'Zieht in kleinen Herden über offenes Land.', 'Die weit geschwungenen Hörner sehen gefährlicher aus, als das Tier ist. Mit einem leeren Eimer lässt es sich melken.'),
  mob(MobType.Pickhuhn, 'pickhuhn', 'Pickhuhn', 'Scharrt fast überall, wo Gras wächst.', 'Findet mit seinem kräftigen Schnabel jedes Korn. Es legt von Zeit zu Zeit ein Ei und segelt flatternd von jeder Klippe, ohne sich weh zu tun.'),
  mob(MobType.Moderling, 'moderling', 'Moderling', 'Kommt nachts aus dem Dunkeln.', 'Ein gebeugter Haufen aus Erde und altem Moos, der im Dunkeln erwacht. Sonnenlicht lässt ihn zerbröseln. Er ist langsam, aber er kommt selten allein.'),
  mob(MobType.Dornling, 'dornling', 'Dornling', 'Raschelt nachts zwischen den Bäumen.', 'Schleudert Dornen aus sicherer Entfernung und weicht zurück, wenn man ihm zu nahe kommt. Ein Schild oder ein Baumstamm hält seine Geschosse auf.'),
  mob(MobType.Krabbler, 'krabbler', 'Höhlenkrabbler', 'Lebt in Höhlen und klettert an Wänden.', 'Sechs Beine, ein Panzer voller Kristalle und keine Scheu vor senkrechten Wänden. Bei Tageslicht verliert er die Angriffslust.'),
  mob(MobType.Sporling, 'sporling', 'Sporling', 'Taucht leise hinter dir auf.', 'Wenn der Pilzhut anschwillt, ist es Zeit zu rennen: Er platzt in einer Wolke aus Sporen. Wer rechtzeitig Abstand nimmt, beruhigt ihn wieder.'),
  mob(MobType.Steinhueter, 'steinhueter', 'Steinhüter', 'Schläft in den Wächterkammern der Tiefe.', 'Eine Statue mit einem Auftrag. Er stampft so heftig auf, dass es einem den Boden unter den Füssen wegzieht. Wer im richtigen Moment springt, spürt nichts.'),
  mob(MobType.Siedler, 'siedler', 'Siedler', 'Wohnt in Dörfern.', 'An der Kleidung erkennt man den Beruf. Siedler handeln gegen Goldmünzen, verteilen Aufträge und merken sich, wer ihnen geholfen hat.'),
  mob(MobType.Schlackenkoloss, 'schlackenkoloss', 'Schlackenkoloss', 'Schläft in der Esse einer Glutschmiede.', 'Was beim Schmieden übrig blieb, ist eines Nachts aufgestanden. Solange er glüht, biegt sich jede Klinge. Schreckt man ihn ab, wird er spröde. Seine Druckwelle läuft über den Boden, und im Sturm kann er nicht lenken.', 6),
  mob(MobType.Brummel, 'brummel', 'Brummel', 'Brummt bei Tag von Blüte zu Blüte.', 'Ihr Bauch leuchtet, weil sie auch in dunkle Blüten sieht. Sie sticht nie. Mit einer Blüte gefüttert, zieht sie in einen Wabenkorb und bestäubt die Felder ringsum. Welche Blüten dort wachsen, schmeckt man später im Honig.'),
  mob(MobType.Riffling, 'riffling', 'Riffling', 'Klein, bunt und immer in Gesellschaft.', 'Es gibt ihn in vier Zeichnungen. Jeder Schwarm trägt dieselbe, als hätten sie sich abgesprochen.', 6),
  mob(MobType.Riffrochen, 'riffrochen', 'Riffrochen', 'Gleitet mit weiten Flügelschlägen durchs Meer.', 'Für ein Büschel Seegras nimmt er jemanden ein Stück mit. Er schwimmt dorthin, wohin man schaut, und mit genug Schwung springt er aus dem Wasser.', 6),
  mob(MobType.Lanzenmuraene, 'lanzenmuraene', 'Lanzenmuräne', 'Wohnt in Riffen und schaut finster.', 'Bevor sie zustösst, reisst sie das Maul auf. Wer dann zur Seite schwimmt, hat gewonnen: Mitten im Stoss kann sie nicht lenken.', 6),
  mob(MobType.Silberling, 'silberling', 'Silberling', 'Schwimmt in Schwärmen durch Seen und Meere.', 'Er richtet sich immer nach seinen Nachbarn. Schwimmt einer nach links, tun es alle. An Land hüpft er hilflos zurück zum Wasser.'),
  mob(MobType.Glimmqualle, 'glimmqualle', 'Glimmqualle', 'Leuchtet im tiefen Wasser.', 'Bernsteinfarben und wunderschön, solange man sie nicht anfasst: Ihre Fäden brennen. Glimmstaub entsteht in ihrem Kern.'),
  mob(MobType.Moosfuchs, 'moosfuchs', 'Moosfuchs', 'Streift durch Taiga und Wald.', 'Seine Ohren rollen sich ein wie junger Farn. Mit Waldbeeren gewinnt man sein Vertrauen. Danach folgt er dir und verteidigt dich.'),
  mob(MobType.Huepfer, 'huepfer', 'Steppenhüpfer', 'Springt in kleinen Gruppen durch die Savanne.', 'Er läuft nicht, er hüpft, und zwar weiter als alles andere auf vier Pfoten. Fremden traut er nicht. Wer sich anschleicht und Weizen mitbringt, bekommt eine Chance.'),
  mob(MobType.Sandlaeufer, 'sandlaeufer', 'Sandläufer', 'Hetzt nachts durch die Wüste.', 'Hoch gestellte Beine unter drei Sandsteinplatten. Er schlägt blitzschnell zu und ist schon wieder weg, bevor man ausholt.'),
  mob(MobType.Schlickling, 'schlickling', 'Schlickling', 'Liegt im Sumpf und sieht aus wie Schlamm.', 'Er wartet flach am Boden, bis jemand auf ihn tritt. Seine Treffer kleben und machen langsam.'),
  mob(MobType.Glutfalter, 'glutfalter', 'Glutfalter', 'Tanzt nachts um Laternen.', 'Sein Hinterleib glimmt wie ein Stück Kohle. Er passt in eine Glasflasche und leuchtet darin weiter.'),
  mob(MobType.Kraemer, 'kraemer', 'Wanderkrämer', 'Zieht an manchen Tagen vorbei. Man hört ihn, bevor man ihn sieht.', 'Verkauft Dinge, die es im Dorf nicht gibt, und zahlt gut für warmes Essen und seltene Fische. Am Abend ist er wieder weg. Wo er schläft, verrät er niemandem.'),
  mob(MobType.Marktkroete, 'marktkroete', 'Marktkröte', 'Trägt einen ganzen Laden auf dem Rücken.', 'Gutmütig, geduldig und stärker als drei Hornrinder. Das Glöckchen an ihrer Markise hat sie sich angeblich selbst ausgesucht.'),
  mob(MobType.Schattling, 'schattling', 'Schattling', 'Schleicht bei einem Nachtansturm ins Dorf.', 'Klein, schnell und feige. Er weicht jedem Schlag aus und kümmert sich nur um den Dorfstein. Tageslicht löst ihn auf wie Morgennebel.'),
  mob(MobType.Nachtvogt, 'nachtvogt', 'Nachtvogt', 'Führt den Nachtansturm an.', 'Unter dem Geweihhelm steckt mehr Hunger als Verstand. Sein Horn treibt die anderen an. Wer es ihm abnimmt, kann sie damit genauso gut verjagen.'),
  mob(MobType.Irrlicht, 'irrlicht', 'Irrlicht', 'Flackert an Nebelmorgen zwischen den Bäumen.', 'Niemand weiss, was es ist. Es schwebt voraus, wartet und schwebt weiter. Wer ihm geduldig folgt, findet etwas Vergrabenes. Wer danach schlägt, findet nichts.'),
  mob(MobType.Fahlfalter, 'fahlfalter', 'Fahlfalter', 'Flattert am Sternenrand.', 'Brut der Fahlmotte. Die Zeichnung auf dem Rücken sieht aus wie ein Schädel. Er steigt hoch und stösst im Sturzflug herab.'),
  mob(MobType.Fahlmotte, 'fahlmotte', 'Fahlmotte', 'Schläft in einem Kokon, weit hinter dem Horizont.', 'Sie frisst Licht. Nur wenn genug Sternlaternen brennen, ist sie geblendet und verwundbar, darum löscht sie eine nach der anderen.'),
  mob(MobType.Grottling, 'grottling', 'Grottling', 'Schwimmt in den Teichen der Moosgrotten.', 'Ein bleicher Molch mit Kiemen wie Federn. Er hat nie die Sonne gesehen. Leuchtbeeren sind für ihn das Grösste.', 5),
  mob(MobType.Kristallkrabbe, 'kristallkrabbe', 'Kristallkrabbe', 'Lebt in Kristallgrotten.', 'Auf ihrem Panzer wachsen dieselben Kristalle wie an der Decke. Sie tut niemandem etwas, merkt sich aber, wer angefangen hat.', 5),
  mob(MobType.Lauscher, 'lauscher', 'Lauscher', 'Hört dich in den Tropfsteinhöhlen, bevor du ihn siehst.', 'Augen hat er keine, dafür riesige Ohren. Er läuft zum letzten Geräusch, das er gehört hat. Wer schleicht oder etwas wegwirft, führt ihn in die Irre.', 5),

  // --- Pflanzen ------------------------------------------------------------
  plant('eiche', 'Eiche', ['eichenstamm', 'eichenlaub', 'setzling_eiche'], 'Der häufigste Baum im Wald.', 'Zuverlässig, stark und überall zu Hause. Aus dem Laub fallen ab und zu Äpfel.'),
  plant('birke', 'Birke', ['birkenstamm', 'birkenlaub', 'setzling_birke'], 'Heller Baum mit schwarzen Flecken.', 'Ihr helles Holz lässt Räume grösser wirken. In Birkenhainen steht sie so dicht, dass man das Rauschen von Weitem hört.'),
  plant('fichte', 'Fichte', ['fichtenstamm', 'fichtennadeln', 'setzling_fichte'], 'Wächst, wo es kühl ist.', 'Schlank und dunkel. Vom Schnee lässt sie sich nicht beeindrucken, ihre Zweige geben einfach nach.'),
  plant('akazie', 'Akazie', ['akazienstamm', 'akazienlaub', 'setzling_akazie'], 'Steht einsam in der Savanne.', 'Die flache Krone wirft in der heissen Savanne den einzigen Schatten weit und breit.', 3),
  plant('tropenbaum', 'Tropenbaum', ['tropenstamm', 'tropenlaub', 'setzling_tropen'], 'Ragt im Dschungel über alles hinaus.', 'Er wächst dem Licht entgegen, bis kein Nachbar mehr höher ist. Das Holz ist rötlich und warm.', 3),
  plant('sumpfbaum', 'Sumpfbaum', ['sumpflaub'], 'Lässt im Sumpf die Zweige hängen.', 'Eine Eiche, die sich ans nasse Leben gewöhnt hat. Ihr Laub ist zäh und fast blau.'),
  plant('silberbaum', 'Silberbaum', ['silberstamm', 'silberlaub'], 'Wächst nicht auf dieser Welt.', 'Seine Blätter klingen, wenn der Wind durchgeht. Er lebt vom Licht der Sterne.'),
  plant('gras', 'Grasbüschel', ['grasbueschel'], 'Du stehst vermutlich gerade darin.', 'Unscheinbar, aber voller Weizensamen. So fängt jeder Acker an.'),
  plant('tang', 'Tang', ['meerespflanze'], 'Wogt in kühlen Meeren vom Grund bis fast nach oben.', 'Er wächst schnell nach, wenn der untere Teil stehen bleibt. Getrocknet schmeckt er salzig, geflochten hält er so gut wie Hanf.', 6),
  plant('ahorn', 'Ahorn', ['ahornlaub', 'ahornstamm', 'ahornsetzling', 'laubhaufen'], 'Färbt ganze Wälder bunt.', 'Jeder Baum entscheidet sich für seine eigene Farbe. Mit einer Glasflasche lässt sich der Stamm anzapfen. Unter dem Laub findet man Kastanien, obwohl niemand weiss, woher sie kommen.', 6),
  plant('aschenblume', 'Aschenblume', ['aschenblume'], 'Blüht dort, wo sonst nichts mehr wächst.', 'Sie glimmt noch, wenn man sie längst gepflückt hat. Als Gewürz schützt sie vor Feuer.', 6),
  plant('farn', 'Farn', ['farn'], 'Mag Schatten und Feuchtigkeit.', 'Eine der ältesten Pflanzen überhaupt. Die jungen Wedel rollen sich ein wie die Ohren des Moosfuchses.', 3),
  plant('sonnenkelch', 'Sonnenkelch', ['sonnenkelch'], 'Eine gelbe Blume auf der Wiese.', 'Dreht seinen Kelch den ganzen Tag der Sonne nach. Im Kräuterkessel macht er flinke Beine.'),
  plant('glutmohn', 'Glutmohn', ['glutmohn'], 'Eine rote Blume auf der Wiese.', 'Seine Blüte fühlt sich warm an. Im Kräuterkessel wird daraus das Elixier der Heilung.'),
  plant('sternblume', 'Sternblume', ['sternblume'], 'Eine blaue Blume in Wiesen.', 'Fünf spitze Blätter, genau wie ein gezeichneter Stern. Wer sie braut, springt höher.', 3),
  plant('margerite', 'Margerite', ['margerite'], 'Eine weisse Blume in Wiesen.', 'Sie liebt mich, sie liebt mich nicht. Das Ergebnis hängt davon ab, wo man anfängt zu zählen.', 3),
  plant('lavendel', 'Lavendel', ['lavendel'], 'Duftet violett.', 'Beruhigt und schärft zugleich die Sinne: Sein Elixier lässt dich im Dunkeln sehen.', 3),
  plant('duerrstrauch', 'Dürrstrauch', ['duerrstrauch'], 'Klammert sich an den Wüstensand.', 'Sieht tot aus und ist es meistens nicht. Brennt gut und gibt brauchbare Stöcke.'),
  plant('kaktus', 'Kaktus', ['kaktus'], 'Steht in der Wüste. Nicht anfassen.', 'Speichert Wasser für Monate und schützt es mit Stacheln. Im Kräuterkessel schützt er vor Feuer.'),
  plant('schilf', 'Schilf', ['schilf'], 'Wächst am Wasser.', 'Aus seinen Halmen wird Papier, aus Papier ein Buch. Vielleicht sogar dieses hier.', 3),
  plant('seerose', 'Seerose', ['seerose'], 'Treibt auf stillem Wasser.', 'Trägt mehr, als man denkt. Mit ihr im Kessel braucht man unter Wasser keine Luft.', 3),
  plant('beerenstrauch', 'Beerenstrauch', ['beerenstrauch'], 'Trägt rote Früchte.', 'Waldbeeren wachsen nach dem Pflücken nach. Moosfüchse lassen dafür alles stehen.'),
  plant('braunpilz', 'Braunpilz', ['braunpilz'], 'Mag es dunkel und feucht.', 'Schmeckt nach Nuss. Zusammen mit einem Fleckenpilz wird daraus ein guter Eintopf.', 3),
  plant('fleckenpilz', 'Fleckenpilz', ['fleckenpilz'], 'Rot mit weissen Punkten.', 'Roh sollte man ihn lieber nicht probieren. Gebraut verleiht er Kraft.', 3),
  plant('kuerbis', 'Kürbis', ['kuerbis', 'kuerbisranke'], 'Orange und schwer zu übersehen.', 'Wächst an einer Ranke, die nie aufgibt. Mit einer Fackel im Bauch wird er zur Laterne.', 3),
  plant('weizen', 'Weizen', ['weizen'], 'Braucht Acker, Wasser und Geduld.', 'Acht Stufen vom Keim bis zur goldenen Ähre. Aus drei Garben wird ein Brot.'),
  plant('karotte', 'Karotte', ['karotten'], 'Wächst mit dem Kopf nach unten.', 'Man sieht nur das Grün, das Gute steckt im Boden. Grunzel sehen das genauso.'),
  plant('sternmoos', 'Sternmoos', ['sternmoos'], 'Bedeckt schwebende Inseln.', 'Ein Teppich, der im Dunkeln schwach schimmert. Man geht darauf wie auf Wolken.'),
  plant('leuchtfarn', 'Leuchtfarn', ['leuchtfarn'], 'Leuchtet, wo es nie Tag wird.', 'Sein Licht lockt Fahlfalter an. Ob ihm das recht ist, weiss niemand.'),
  plant('grottenmoos', 'Grottenmoos', ['grottenmoos'], 'Polstert manche Höhlen.', 'Weich, feucht und viel leuchtender grün, als es ohne Sonne sein dürfte.', 5),
  plant('haengeranke', 'Hängeranke', ['haengeranke'], 'Baumelt von Höhlendecken.', 'Man kann an ihr klettern. Trägt sie Leuchtbeeren, braucht man keine Fackel.', 5),
  plant('grottenblatt', 'Grottenblatt', ['grottenblatt'], 'Grosse Blätter tief unter der Erde.', 'Fängt mit seinen breiten Blättern jeden Tropfen auf, der von der Decke fällt.', 5),

  // --- Gestein -------------------------------------------------------------
  rock('stein', 'Stein', ['stein', 'bruchstein'], 'Liegt unter allem anderen.', 'Das Fundament der Welt. Mit einer Spitzhacke bricht er zu Bruchstein, in der Schmelze wird er wieder glatt.'),
  rock('sandstein', 'Sandstein', ['sandstein'], 'Unter Wüsten und Stränden.', 'Sand, der lange genug unter Druck stand. Jede Schicht erzählt von einem Sturm.'),
  rock('lehm', 'Lehm', ['lehm'], 'Am Grund von Gewässern.', 'Weich und formbar. Gebrannt wird er zu Ziegeln, die jedes Haus gemütlicher machen.'),
  rock('kies', 'Kies', ['kies'], 'Rutscht einem gern auf den Kopf.', 'Fällt, sobald nichts mehr darunter ist. Wer genau hinsieht, findet Feuersteine.'),
  rock('kohle', 'Kohleerz', ['kohleerz'], 'Schwarze Flecken im Stein.', 'Uralte Wälder, zusammengepresst. Eine Kohle brennt lang genug für acht Barren.'),
  rock('kupfer', 'Kupfererz', ['kupfererz'], 'Grünlich-orange, oft weit oben.', 'Leicht zu schmelzen und schön anzusehen. Loren, Ferngläser und die erste ordentliche Rüstung bestehen daraus.', 3),
  rock('eisen', 'Eisenerz', ['eisenerz', 'tiefen_eisenerz'], 'Braucht mindestens eine Steinspitzhacke.', 'Ohne Eisen kein Eimer, keine Schere, keine Schienen. Der Anfang von allem Grösseren.'),
  rock('gold', 'Golderz', ['golderz', 'tiefen_golderz'], 'Glänzt in der Tiefe.', 'Zu weich für Werkzeug, aber Siedler nehmen nichts anderes als Münzen an.', 3),
  rock('runen', 'Runenerz', ['runenerz', 'tiefen_runenerz'], 'Türkis und tief unten.', 'Die Kristalle summen leise, wenn man sie ans Ohr hält. Am Runentisch wecken sie, was im Metall schläft.', 3),
  rock('glimm', 'Glimmerz', ['glimmerz', 'tiefen_glimmerz'], 'Flackert, wenn man es berührt.', 'In seinem Staub fliesst ein Signal wie Wasser in einem Bach. Damit baut man Dinge, die von selbst arbeiten.', 4),
  rock('lumit', 'Lumiterz', ['lumiterz', 'tiefen_lumiterz'], 'Violettes Funkeln, ganz tief.', 'Das härteste, was sich schmieden lässt. Man findet es nie zufällig, nur nach langem Graben.'),
  rock('tiefenstein', 'Tiefenstein', ['tiefenstein'], 'Dort, wo der Stein dunkel wird.', 'Dichter und zäher als gewöhnlicher Stein. Hier unten ist es so still, dass man das eigene Herz hört.', 3),
  rock('leuchtkristall', 'Leuchtkristall', ['leuchtkristall'], 'Licht ohne Flamme.', 'Er leuchtet seit Jahrtausenden und wird es noch tun, wenn die letzte Fackel verloschen ist.'),
  rock('glutglas', 'Glutglas', ['glutglas'], 'Entsteht, wo Feuer auf Wasser trifft.', 'Schwarz, scharf und fast unzerstörbar. Nicht einmal ein Sprengfass kratzt daran.'),
  rock('urgestein', 'Urgestein', ['urgestein'], 'Tiefer geht es nicht.', 'Keine Spitzhacke hat hier je etwas ausgerichtet. Was darunter liegt, bleibt ein Geheimnis.'),
  rock('tropfstein', 'Tropfstein', ['tropfstein', 'zapfen'], 'Hängt lose über deinem Kopf.', 'Wächst in hundert Jahren kaum einen Finger breit. Ein lautes Geräusch genügt, und der Zapfen fällt.', 5),
  rock('kristall', 'Grottenkristall', ['kristall_violett', 'kristall_tuerkis', 'kristall_rosa', 'druse_violett', 'druse_tuerkis', 'druse_rosa'], 'Wächst in schillernden Grotten.', 'Es gibt ihn in Violett, Türkis und Rosa. Drusen wachsen nach, wenn man den Kristall dahinter stehen lässt.', 5),
  rock('glitzerfels', 'Glitzerfels', ['glitzerfels'], 'Umhüllt die Kristallgrotten.', 'Heller Fels voller winziger Splitter. Wer ihn findet, ist kurz vor etwas Schönem.', 5),
  rock('glutherz', 'Glutherz', ['glutherz'], 'Schlug einmal in einem Koloss.', 'Es kühlt nie aus. Schmelze, Kessel oder Kochstelle daneben brauchen keinen Brennstoff mehr. Oder man schmiedet daraus einen Hammer, der ganze Wände auf einmal umlegt.', 6),
  rock('koralle', 'Korallenstein', ['korallenstein'], 'Kein Stein, auch wenn er sich so anfühlt.', 'Millionen winziger Tiere haben ihn gebaut. Im Hellen treibt er bunte Fächer, nachts schimmert er.', 6),
  rock('riesenmuschel', 'Riesenmuschel', ['riesenmuschel'], 'Öffnet und schliesst sich, wie es ihr passt.', 'Schleichend lässt sich eine Perle herausnehmen, ohne dass sie zuschnappt. Wer ein Sandkorn hineinlegt, bekommt später eine neue. Mit einer Steinspitzhacke lässt sie sich sogar umsiedeln.', 6),
  rock('luftquelle', 'Luftquelle', ['luftquelle'], 'Blubbert am Meeresgrund.', 'In den Blasen kann man atmen, und sie tragen sanft nach oben. Alte Tauchergilden bauten ihre Hallen genau darüber.', 6),
  rock('sinter', 'Sinter', ['sinter'], 'Setzt sich ab, wo heisses Wasser fliesst.', 'Schicht für Schicht aus gelöstem Kalk. Die Farben verraten, wie warm das Wasser ist: Türkis ist die Mitte, Orange der Rand.', 6),
  rock('geysir', 'Geysir', ['geysir'], 'Brodelt erst, dann hebt er ab.', 'Wer sich zur richtigen Zeit daraufstellt, fliegt fünfzehn Blöcke hoch. Mit einer Steinspitzhacke lässt er sich ausgraben und zu Hause wieder einsetzen.', 6),
  rock('basalt', 'Basalt', ['basalt'], 'Erkaltete Lava in sechseckigen Säulen.', 'Je langsamer sie abkühlt, desto regelmässiger wird das Muster. Am Rand eines Vulkans sieht es aus wie gemauert.', 6),
  rock('glutstein', 'Glutstein', ['glutstein'], 'Zu heiss zum Barfusslaufen.', 'Wer schleicht, verbrennt sich nicht. In der Schmelze hält ein Block länger als eine ganze Handvoll Kohle.', 6),
  rock('sternenbrocken', 'Sternenbrocken', ['sternenbrocken'], 'Fällt in Sternschnuppennächten vom Himmel.', 'Glüht bis zum Morgen. In seinem Inneren stecken Splitter, die es sonst nur am Sternenrand gibt.'),
  rock('randstein', 'Randstein', ['randstein'], 'Woraus schwebende Inseln bestehen.', 'Leichter als er aussieht. Vielleicht schwebt er deshalb.'),
  rock('sternglas', 'Sternglas', ['sternglas'], 'Hält das Licht der Sterne fest.', 'Schaut man hindurch, sieht man den Himmel, auch wenn eine Decke darüber ist.'),

  // --- Orte ----------------------------------------------------------------
  place('ebene', 'Ebene', 'grasbueschel', 'Weites, flaches Grasland.', 'Viel Himmel, wenig Hindernisse. Der beste Ort für das erste Haus.', { biome: Biome.Plains }),
  place('wald', 'Wald', 'eichenlaub', 'Bäume, so weit das Auge reicht.', 'Holz gibt es hier genug. Verlaufen kann man sich trotzdem.', { biome: Biome.Forest }),
  place('birkenhain', 'Birkenhain', 'birkenlaub', 'Ein heller Wald.', 'Die weissen Stämme machen den Hain selbst an trüben Tagen freundlich.', { biome: Biome.BirchGrove, gen: 3 }),
  place('wiese', 'Blumenwiese', 'margerite', 'Summt und duftet.', 'Alle Farben auf einmal. Wer Elixiere braut, sollte hier wohnen.', { biome: Biome.Meadow, gen: 3 }),
  place('taiga', 'Taiga', 'fichtennadeln', 'Kühler Nadelwald.', 'Es riecht nach Harz. Moosfüchse sind hier zu Hause.', { biome: Biome.Taiga }),
  place('schneefelder', 'Schneefelder', 'schnee', 'Weiss und still.', 'Der Schnee schluckt jedes Geräusch ausser den eigenen Schritten.', { biome: Biome.Snowfields }),
  place('gebirge', 'Gebirge', 'stein', 'Steil und windig.', 'Von oben sieht man jedes Dorf. Der Weg hinunter geht schneller, als einem lieb ist.', { biome: Biome.Mountains }),
  place('wueste', 'Wüste', 'kaktus', 'Sand und Sonne.', 'Am Tag leer, in der Nacht nicht. Irgendwo unter dem Sand liegt ein alter Brunnen.', { biome: Biome.Desert }),
  place('savanne', 'Savanne', 'akazienlaub', 'Trockenes Gras und einzelne Bäume.', 'Hier weht immer ein warmer Wind. Man sieht Besuch schon von Weitem kommen.', { biome: Biome.Savanna, gen: 3 }),
  place('dschungel', 'Dschungel', 'tropenlaub', 'Grün in allen Richtungen, auch oben.', 'Wer den Boden sehen will, muss klettern. Wer den Himmel sehen will, auch.', { biome: Biome.Jungle, gen: 3 }),
  place('sumpf', 'Sumpf', 'seerose', 'Nasse Füsse garantiert.', 'Nebel, Seerosen und Schlamm, der manchmal zurückschaut.', { biome: Biome.Swamp }),
  place('strand', 'Strand', 'sand', 'Wo das Land aufhört.', 'Nirgends schläft man besser als mit dem Rauschen der Wellen im Ohr.', { biome: Biome.Beach }),
  place('ozean', 'Ozean', 'silberling_roh', 'Tief, blau und voller Fische.', 'Ein Kahn, eine Angel und Zeit. Mehr braucht es nicht.', { biome: Biome.Ocean }),
  place('schmiede', 'Glutschmiede', 'esse', 'Vier Kübel, eine kalte Esse und auffallend viel Platz.', 'Hier wurde etwas geschmiedet, das sehr grosse Hände brauchte. Die Löschkübel hängen noch voll Wasser am Galgen, als hätte jemand gewusst, wozu man sie einmal braucht.', { landmark: 'schmiede', gen: 6 }),
  place('eisturm', 'Eisturm', 'frostlampe', 'Eine Nadel aus Eis, in der es blau flackert.', 'Drei Stockwerke, drei Lichterkreise. Kein Frostlicht brennt für sich allein: Wer eines berührt, trifft auch die Nachbarn. Wer hier geduldig war, trägt den Frost danach in der Hand. Selbst glühende Schlacke soll davor erschrecken.', { landmark: 'eisturm', gen: 6 }),
  place('echotempel', 'Echotempel', 'echostein_gelb', 'Überwucherte Stufen, und von innen klingt es.', 'Fünf Steine, fünf Töne und einer, der vorsingt. Wer gut zuhört, dem öffnet sich die Wand. Wer schlecht hört, darf hinschauen: Die Steine leuchten.', { landmark: 'echotempel', gen: 6 }),
  place('riff', 'Korallenriff', 'korallenstein_rot', 'Die Farben sieht man schon vom Kahn aus.', 'Warmes, klares Wasser und dicht an dicht Leben. In den Spalten lauert allerdings jemand mit einem sehr langen Zahn.', { biome: Biome.Reef, gen: 6 }),
  place('tangwald', 'Tangwald', 'tang', 'Ein Wald, durch den man schwimmt.', 'Zwischen den Stängeln verliert man leicht die Richtung. Die Oberfläche ist immer dort, wo es heller wird.', { biome: Biome.Kelp, gen: 6 }),
  place('halle', 'Versunkene Halle', 'perlmuttziegel', 'Eine Glaskuppel auf Säulen, tief unter den Wellen.', 'Die Taucher gingen durch ein Loch im Boden ein und aus. Solange die Kuppel heil ist, bleibt das Wasser draussen, denn die Luft kann nirgends hin.', { landmark: 'halle', gen: 6 }),
  place('herbstwald', 'Herbstwald', 'ahornlaub', 'Bunt, still, und unter den Füssen raschelt es.', 'Hier ist immer Oktober. Ein Sprung in den Laubhaufen tut weniger weh, als man denkt.', { biome: Biome.Autumn, gen: 6 }),
  place('geysirfeld', 'Geysirfeld', 'geysir', 'Weisse Terrassen, bunte Becken, heisser Dampf.', 'In den Becken heilen kleine Wunden von selbst. Auf den Sintertürmen glitzert etwas, aber zu Fuss kommt man nicht hinauf.', { biome: Biome.Geyser, gen: 6 }),
  place('aschenland', 'Aschenland', 'basalt', 'Schwarzer Boden, und es schneit grau.', 'In der Mitte wartet manchmal ein Krater voller Lava. Regen fällt hier keiner, nur Asche.', { biome: Biome.Ash, gen: 6 }),
  place('fluss', 'Fluss', 'schilf', 'Führt immer irgendwohin.', 'Wer sich verlaufen hat, folgt dem Fluss. Früher oder später kommt das Meer.', { biome: Biome.River, gen: 3 }),
  place('dorf', 'Dorf', 'laterne', 'Rauch, Laternen und Stimmen.', 'Jedes Dorf hat einen Namen und eine Glocke. Wer hilft, ist bald kein Fremder mehr.', { event: true, gen: 3 }),
  place('verlies', 'Verlies', 'brutstein', 'Ein Raum aus Moosstein, tief im Fels.', 'In der Mitte dreht sich ein Brutstein und ruft immer neue Gegner. Die Truhen daneben sind die Mühe wert.', { event: true, gen: 3 }),
  place('waechterkammer', 'Wächterkammer', 'waechterstein', 'Hier schläft etwas Grosses.', 'Polierter Tiefenstein, kein Laut. Der Steinhüter erwacht erst, wenn man seinem Stein zu nahe kommt.', { event: true, gen: 3 }),
  place('wrack', 'Schiffswrack', 'kahn', 'Liegt zerbrochen am Meeresgrund.', 'Ein Lastkahn, der seine letzte Ladung nie abgeliefert hat. Die Truhen sind noch da.', { landmark: 'wrack', gen: 4 }),
  place('huette', 'Waldhütte', 'kraeuterkessel', 'Ein Dach zwischen den Bäumen.', 'Hier wohnte jemand, der sich mit Kräutern auskannte. Der Kessel ist noch brauchbar.', { landmark: 'huette', gen: 4 }),
  place('brunnen', 'Wüstenbrunnen', 'sandstein', 'Eine Mauer, halb im Sand versunken.', 'Oben versandet, darunter eine Kammer. Etwas mit hohen Beinen bewacht sie.', { landmark: 'brunnen', gen: 4 }),
  place('sternwarte', 'Sternwarte', 'sternenlinse', 'Ein Turm mit blauer Kuppel.', 'Durch die Linse zeigen die Sterne den Weg. In einer klaren Nacht auch einen viel weiteren.', { landmark: 'sternwarte', gen: 4 }),
  place('werkstatt', 'Versunkene Werkstatt', 'zahnradziegel', 'Ein Schornstein ohne Haus.', 'Unter dem Schornstein laufen die Maschinen noch immer. Wer sie versteht, kommt bis zur Schatzkammer.', { landmark: 'werkstatt', gen: 5 }),
  place('moosgrotte', 'Moosgrotte', 'grottenmoos', 'Eine Höhle, die lebt.', 'Teiche, Ranken und Leuchtbeeren. Man vergisst, dass über einem hundert Meter Stein liegen.', { cave: CaveZone.Moosgrotte, gen: 5 }),
  place('kristallgrotte', 'Kristallgrotte', 'kristall_violett', 'Funkelt schon von Weitem.', 'Jeder Schritt klingt nach. Das Licht einer Fackel kommt hier tausendfach zurück.', { cave: CaveZone.Kristallgrotte, gen: 5 }),
  place('tropfsteinhoehle', 'Tropfsteinhöhle', 'tropfstein', 'Es tropft. Leise sein!', 'Zapfen an der Decke, Lauscher im Dunkeln. Der falsche Ort, um einen Block fallen zu lassen.', { cave: CaveZone.Tropfsteinhoehle, gen: 5 }),
  place('sternenrand', 'Sternenrand', 'sternlaterne', 'Hinter dem Horizont geht es weiter.', 'Schwebende Inseln unter ewigen Sternen. Man springt höher, fällt sanfter und möchte eigentlich nicht mehr zurück.', { biome: Biome.Rim }),

  // --- Küche ---------------------------------------------------------------
  dish('gemuesesuppe', 'Gemüsesuppe', 'Nur Gemüse in den Topf.', 'Karotten oder Kürbis, langsam gekocht. Wärmt nach einem langen Tag unter der Erde.'),
  dish('bauerntopf', 'Bauerntopf', 'Fleisch und etwas vom Feld.', 'Das Lieblingsessen in jedem Dorf. Jeder behauptet, das Rezept der eigenen Grossmutter sei das richtige.'),
  dish('jaegertopf', 'Jägertopf', 'Fleisch und Pilze.', 'Was der Wald hergibt, kommt hinein. Mit einem Fleckenpilz darin schlägt man danach kräftiger zu.'),
  dish('grillplatte', 'Grillplatte', 'Nur Fleisch.', 'Viel, deftig und ohne Schnickschnack. Verschiedene Sorten machen satter als dreimal dieselbe.'),
  dish('fischsuppe', 'Fischsuppe', 'Ein Fisch, was dazu passt.', 'Schmeckt am besten in einem Kahn, zubereitet aus dem Fang des Morgens.'),
  dish('meeresallerlei', 'Meeresallerlei', 'Zwei verschiedene Fische.', 'Wer lange genug angelt, bekommt genug Sorten für diesen Topf zusammen.'),
  dish('pilzpfanne', 'Pilzpfanne', 'Pilze, gern mit Gemüse.', 'Duftet nach Waldboden. Die roten Pilze mit den Punkten verlieren beim Kochen ihre Tücken.'),
  dish('kornbrei', 'Kornbrei', 'Weizen ist die Grundlage.', 'Einfach, billig und zuverlässig. Damit sind ganze Expeditionen satt geworden.'),
  dish('suesserbrei', 'Süsser Brei', 'Korn trifft Obst.', 'Frühstück für alle, die gern noch etwas länger im Bett bleiben würden.'),
  dish('beerengruetze', 'Beerengrütze', 'Nur Früchte.', 'Tiefrot und süss. Mit Leuchtbeeren darin sieht man danach auch im Dunkeln, wohin man kleckert.'),
  dish('kraeutertee', 'Kräutertee', 'Nur Blüten und Kräuter.', 'Macht nicht satt, aber die Wirkung der Blüten hält doppelt so lange wie in einer Mahlzeit.'),
  dish('festmahl', 'Festmahl', 'Von allem etwas: mindestens fünf verschiedene Zutaten.', 'Ein Topf, für den man die halbe Welt bereist hat. Er macht satt und heilt.'),
  dish('bruehe', 'Zweifelhafte Brühe', 'Dorn, Sporen und Moos gehören eigentlich nicht ins Essen.', 'Man kann es essen. Man sollte es nicht. Aber jetzt weiss man es wenigstens.'),

  // --- Fische --------------------------------------------------------------
  fish('silberling', 'Silberling', 'silberling_roh', 'Beisst fast überall.', 'Klein, flink und nie allein. Wer einen am Haken hat, hat den ganzen Schwarm erschreckt.'),
  fish('goldbarsch', 'Goldbarsch', 'goldbarsch_roh', 'Glänzt in der Sonne.', 'Steht gern dort, wo das Licht bis zum Grund reicht. Schmeckt so gut, wie er aussieht.'),
  fish('wiesenploetze', 'Wiesenplötze', 'wiesenploetze', 'Mag Regen über offenen Wiesen.', 'Wenn Tropfen Käfer vom Gras ins Wasser spülen, kommt sie an die Oberfläche. Angler freuen sich über schlechtes Wetter.'),
  fish('kupferkarausche', 'Kupferkarausche', 'kupferkarausche', 'Liebt warme Tage zwischen Akazien und Birken.', 'Ihre Schuppen klimpern, wenn man sie schüttelt. Bitte nicht schütteln.', 3),
  fish('sandgruendling', 'Sandgründling', 'sandgruendling', 'Vergräbt sich am Strand und in Oasen.', 'Kaum grösser als eine Hand und so gut getarnt, dass man ihn erst am Haken sieht.'),
  fish('eiszander', 'Eiszander', 'eiszander', 'Fühlt sich im kalten Wasser wohl.', 'Seine Augen leuchten im trüben Schmelzwasser. Er jagt langsam, aber er jagt immer.'),
  fish('farnhecht', 'Farnhecht', 'farnhecht', 'Lauert in der Dämmerung zwischen Pflanzen.', 'Steht reglos im Kraut wie ein versunkener Ast. Bis er es nicht mehr tut.', 3),
  fish('schlammwels', 'Schlammwels', 'schlammwels', 'Wühlt im Sumpf, wenn es dunkel oder nass ist.', 'Findet mit seinen Barteln alles, was andere übersehen. Erzählungen über seine Grösse sind selten übertrieben.'),
  fish('mondkarpfen', 'Mondkarpfen', 'mondkarpfen', 'Steigt in klaren Nächten auf.', 'Er schimmert blass wie der Mond selbst. Bei Wolken bleibt er am Grund und wartet auf die nächste gute Nacht.'),
  fish('tiefenaal', 'Tiefenaal', 'tiefenaal', 'Kommt nachts aus der Tiefe des Ozeans.', 'Tagsüber hat ihn noch niemand gesehen. Seine Augen reflektieren selbst das schwächste Licht.'),
  fish('sturmmakrele', 'Sturmmakrele', 'sturmmakrele', 'Nur für Leute, die bei Gewitter am Meer stehen.', 'Je höher die Wellen, desto wilder springt sie. Danach riecht alles nach Salz und Donner.'),
  fish('blindling', 'Höhlenblindling', 'blindling', 'Lebt, wo nie die Sonne hinkommt.', 'Augen braucht er keine. Er spürt jede Bewegung im Wasser, auch die der Schnur.'),
  fish('bartkoenig', 'Bartkönig', 'bartkoenig', 'Alte Angler sprechen leise von ihm. Bei Sonnenaufgang.', 'Man sagt, es gebe nur einen. Man sagt auch, er lasse sich nur fangen, wenn er gerade Lust dazu hat.', 3),

  // --- Himmel --------------------------------------------------------------
  sight('regen', 'Regen', 'Nimm keinen Schirm mit.', 'Löscht Feuer, tränkt Äcker und lockt die Fische. Nur in Wüste und Savanne wartet man vergeblich.'),
  sight('gewitter', 'Gewitter', 'Erst hell, dann laut.', 'Es wird so dunkel, dass sich Gegner auch am Tag hervorwagen. Wer müde ist, darf das Gewitter verschlafen.'),
  sight('schnee', 'Schneefall', 'Was im Norden vom Himmel fällt.', 'Leiser als Regen und viel hübscher. Spuren verschwinden darin schneller, als man sie macht.'),
  sight('regenbogen', 'Regenbogen', 'Schau nach dem Regen noch einmal hoch.', 'Er steht immer der Sonne gegenüber. Am Ende soll etwas vergraben liegen, aber das Ende geht jedes Mal weiter weg.'),
  sight('vollmond', 'Vollmond', 'Alle acht Nächte ganz rund.', 'Dann sieht man die drei grossen Krater am besten. Die Siedler nennen sie die zwei Brüder und ihr Hund.'),
  sight('polarlicht', 'Polarlicht', 'Klare Nächte im hohen Schnee.', 'Grüne Vorhänge, die lautlos über den Himmel wehen. Es heisst, der Sternenrand schimmere hindurch.'),
  sight('sternschnuppen', 'Sternschnuppennacht', 'Manche Nächte sind heller als andere.', 'Hunderte verglühen, einige kommen an. Wer den Einschlag sieht und schnell ist, findet glühende Brocken voller Sternsplitter.'),
  sight('nebel', 'Nebelmorgen', 'Steh vor der Sonne auf.', 'Gegner sehen kaum weiter als du. Und wenn ein kleines Licht vor dir tanzt: Geh ihm nach, aber erschreck es nicht.'),
  sight('sandsturm', 'Sandsturm', 'Mittags in der Wüste.', 'Der Wind schiebt und zerrt. Er deckt Wege zu und legt dafür frei, was andere vor langer Zeit verloren haben.'),
];
