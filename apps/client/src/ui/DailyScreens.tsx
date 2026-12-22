/** Tagesaufgabe: Ankündigung, Anzeige im Spiel und Ergebnis. */
import { useEffect, useState } from 'preact/hooks';
import { DAILY_TICKS, dailyDay, dailyIcon, dailyTasks } from '@blockcraft/shared';
import { Button } from './Button';
import { playDaily, quitGame } from './controller';
import { bestDaily } from './dailyBest';
import { itemIcon } from './icons';
import { PixelText } from './PixelText';
import { dailyInfo, screen } from './state';

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function TaskList({ day, reached }: { day: number; reached?: readonly string[] }) {
  return (
    <div class="daily-tasks">
      {dailyTasks(day).map((t) => (
        <div key={t.id} class={`daily-task ${reached?.includes(t.id) ? 'done' : ''}`}>
          <img src={itemIcon(dailyIcon(t))} alt="" />
          <span>{t.text}</span>
          <b>+{t.points}</b>
        </div>
      ))}
    </div>
  );
}

/** Ankündigung im Hauptmenü. */
export function DailyScreen() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const day = dailyDay(now);
  const best = bestDaily(day);
  const left = Math.ceil(((day + 1) * 86_400_000 - now) / 1000);
  return (
    <div class="screen panel-screen">
      <div class="panel">
        <h2 class="title">
          <PixelText text="Tagesaufgabe" px={3} />
        </h2>
        <p>
          Heute spielen alle dieselbe Welt. Du hast {DAILY_TICKS / 1200} Minuten und ein Leben. Punkte gibt es für Erfahrung, Ziele und diese drei Aufgaben:
        </p>
        <TaskList day={day} />
        <p class="hint">
          {best > 0 ? `Dein Bestwert heute: ${best} Punkte. ` : ''}Neue Aufgabe in {Math.floor(left / 3600)} Std. {Math.floor((left % 3600) / 60)} Min. Diese Welt wird nicht gespeichert.
        </p>
        <div class="row">
          <Button kind="primary" onClick={() => void playDaily()}>
            Los gehts
          </Button>
          <Button onClick={() => (screen.value = 'menu')}>Zurück</Button>
        </div>
      </div>
    </div>
  );
}

/** Restzeit, Punkte und Aufgaben während des Laufs. */
export function DailyHud() {
  const d = dailyInfo.value;
  if (!d) return null;
  return (
    <div class="daily-hud">
      <div class={`daily-clock ${d.left <= 60 ? 'soon' : ''}`}>
        <PixelText text={clock(d.left)} px={3} />
        <span>{d.points} Punkte</span>
      </div>
      <TaskList day={d.day} reached={d.reached} />
    </div>
  );
}

export function DailyEnd() {
  const d = dailyInfo.value;
  if (!d) return null;
  const best = bestDaily(d.day);
  return (
    <div class="screen overlay">
      <div class="panel">
        <h2 class="title">
          <PixelText text={d.dead ? 'Vorbei' : 'Zeit ist um'} px={3} />
        </h2>
        <p class="score">{d.points} Punkte</p>
        <TaskList day={d.day} reached={d.reached} />
        <p class="hint">{d.points >= best ? 'Das ist dein bester Lauf heute!' : `Dein Bestwert heute: ${best} Punkte.`}</p>
        <div class="stack">
          <Button kind="primary" onClick={() => void playDaily()}>
            Nochmal
          </Button>
          <Button onClick={() => void quitGame(true)}>Zum Hauptmenü</Button>
        </div>
      </div>
    </div>
  );
}
