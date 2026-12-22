/** Baupläne (Taste B): markierten Bereich speichern, Pläne einsetzen, als Datei sichern und auf Toki teilen. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { blueprintCost, cleanPlanName, decodeBlueprint, getItem, PLAN_MAX_TEXT, PLAN_NAME_CHARS, type Blueprint } from '@blockcraft/shared';
import { listCreations, reportCreation, shareCreation, tokiReason, unshareCreation, type TokiCreation } from '../net/toki';
import { drawPlan, planPicture } from '../plans/planImage';
import { deletePlan, fetchCreation, listPlans, MAX_PLANS, PlanError, putPlan, readPlan, storedFrom, type StoredPlan } from '../plans/PlanStore';
import { currentGame, closePlans } from './controller';
import { itemIcon } from './icons';
import { PixelText } from './PixelText';
import { openedPlan, playerState, screen, shareState, showNotice } from './state';

function PlanPicture({ plan, w, h }: { plan: Blueprint; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawPlan(plan, w * 2, h * 2, ref.current);
  }, [plan, w, h]);
  return <canvas ref={ref} class="plan-pic" style={{ aspectRatio: `${w} / ${h}` }} aria-hidden="true" />;
}

const size = (p: { w: number; h: number; d: number }): string => `${p.w} × ${p.d} × ${p.h}`;

/** Material mit dem, was schon im Inventar liegt. */
function Materials({ plan }: { plan: Blueprint }) {
  const state = playerState.value;
  const free = !currentGame() || state?.mode === 'creative';
  const have = (id: number): number => (state?.main ?? []).reduce((n, s) => n + (s?.id === id ? s.count : 0), 0);
  return (
    <div class="plan-cost">
      {[...blueprintCost(plan)]
        .sort((a, b) => b[1] - a[1])
        .map(([id, n]) => (
          <span key={id} class={free || have(id) >= n ? '' : 'missing'} title={getItem(id)?.name}>
            <img src={itemIcon(id)} alt={getItem(id)?.name ?? ''} />
            {free ? n : `${Math.min(have(id), n)}/${n}`}
          </span>
        ))}
    </div>
  );
}

function download(p: StoredPlan): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([p.text], { type: 'application/json' }));
  a.download = `${p.name.replace(/[^\w\-äöüÄÖÜ ]+/g, '_')}.bcplan`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function Community({ onSaved }: { onSaved: (p: StoredPlan) => void }) {
  const [items, setItems] = useState<TokiCreation[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState('Wird geladen …');
  const [busy, setBusy] = useState('');
  const load = async (after: string | null): Promise<void> => {
    try {
      const r = await listCreations('new', after);
      const list = Array.isArray(r?.items) ? r.items : [];
      setItems((old) => (after ? [...old, ...list] : list));
      setNext(typeof r?.next === 'string' ? r.next : null);
      setState(list.length || after ? '' : 'Noch hat niemand einen Bauplan geteilt. Mach den Anfang!');
    } catch (err) {
      setState(tokiReason(err));
    }
  };
  useEffect(() => void load(null), []);
  const take = async (c: TokiCreation): Promise<void> => {
    setBusy(c.id);
    try {
      const stored = await fetchCreation(c.id);
      showNotice(`Bauplan «${stored.name}» gespeichert.`);
      onSaved(stored);
    } catch (err) {
      showNotice(err instanceof PlanError ? err.message : tokiReason(err), 5000);
    }
    setBusy('');
  };
  return (
    <>
      {state && <p class="hint">{state}</p>}
      <div class="plan-grid">
        {items.map((c) => (
          <div key={c.id} class="plan-card">
            {/^(https:|blob:|data:image\/)/.test(String(c.picture)) && <img class="plan-pic" src={c.picture} alt="" loading="lazy" />}
            <b>{cleanPlanName(c.name)}</b>
            <small>{c.mine ? 'von dir' : `von ${String(c.by ?? 'jemandem').slice(0, 24)}`}</small>
            <div class="plan-actions">
              <button class="btn small primary" type="button" disabled={!!busy} onClick={() => void take(c)}>
                {busy === c.id ? 'Lädt …' : 'Übernehmen'}
              </button>
              {!c.mine && (
                <button class="btn small" type="button" onClick={() => void reportCreation(c.id).catch((e: unknown) => showNotice(tokiReason(e)))}>
                  Melden
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {next && (
        <div class="row">
          <button class="btn" type="button" onClick={() => void load(next)}>
            <PixelText text="Mehr laden" px={2} />
          </button>
        </div>
      )}
    </>
  );
}

export function PlansScreen() {
  const [plans, setPlans] = useState<StoredPlan[] | null>(null);
  const [tab, setTab] = useState<'eigene' | 'toki'>('eigene');
  const [picked, setPicked] = useState<string | null>(openedPlan.value);
  const [sharing, setSharing] = useState(false);
  const [confirm, setConfirm] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const tool = currentGame()?.planTool;
  const [draft, setDraft] = useState<Blueprint | string | null>(() => (tool?.a && tool.b ? tool.capture('Bauplan') : null));
  const [name, setName] = useState('');
  const reload = async (id?: string): Promise<void> => {
    const list = await listPlans();
    setPlans(list);
    if (id) setPicked(id);
  };
  useEffect(() => {
    openedPlan.value = null;
    void reload();
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Escape' || screen.value !== 'plans') return;
      e.preventDefault();
      closePlans();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const save = async (): Promise<void> => {
    if (!draft || typeof draft === 'string') return;
    if ((plans?.length ?? 0) >= MAX_PLANS) return showNotice(`Höchstens ${MAX_PLANS} Baupläne. Lösche zuerst alte.`);
    const stored = storedFrom(draft, name || `Bauplan ${(plans?.length ?? 0) + 1}`);
    if (!stored) return showNotice('Der Bauplan ist zu gross.');
    await putPlan(stored);
    if (tool) tool.a = tool.b = null;
    setDraft(null);
    await reload(stored.id);
  };
  const read = async (f: File | undefined): Promise<void> => {
    if (!f) return;
    const b = f.size > PLAN_MAX_TEXT * 2 ? 'Kein gültiger Bauplan' : decodeBlueprint(await f.text());
    if (typeof b === 'string') return showNotice(`${b}.`);
    const stored = storedFrom(b);
    if (!stored) return;
    await putPlan(stored);
    await reload(stored.id);
  };
  const share = async (p: StoredPlan, b: Blueprint): Promise<void> => {
    const picture = planPicture(b);
    if (!picture) return showNotice('Dein Browser kann kein Bild davon erstellen.');
    setSharing(true);
    try {
      const r = await shareCreation(p.name, p.text, picture, p.from ?? null);
      await putPlan({ ...p, shared: r.id });
      showNotice('Geteilt! Andere finden deinen Bauplan jetzt auf Toki.');
      await reload();
    } catch (err) {
      showNotice(tokiReason(err), 5000);
    }
    setSharing(false);
  };
  const unshare = async (p: StoredPlan): Promise<void> => {
    try {
      await unshareCreation(p.shared!);
      showNotice('Nicht mehr geteilt.');
    } catch (err) {
      if ((err as { code?: string })?.code !== 'gone') return showNotice(tokiReason(err));
    }
    const { shared: _weg, ...rest } = p;
    await putPlan(rest);
    await reload();
  };
  const remove = async (p: StoredPlan): Promise<void> => {
    if (confirm !== p.id) return setConfirm(p.id);
    await deletePlan(p.id);
    setConfirm('');
    setPicked(null);
    await reload();
  };

  const current = plans?.find((p) => p.id === picked) ?? null;
  const currentPlan = current ? readPlan(current) : null;
  const online = shareState.value !== 'off';
  return (
    <div class="screen overlay">
      <div class="panel plans-panel">
        <h2 class="title">
          <PixelText text="Baupläne" px={4} />
        </h2>
        {draft !== null && (
          <div class="plan-draft">
            {typeof draft === 'string' ? (
              <p class="hint">{draft}.</p>
            ) : (
              <>
                <PlanPicture plan={draft} w={200} h={140} />
                <div>
                  <label>
                    {`Neuer Bauplan · ${size(draft)}`}
                    <input
                      autofocus
                      value={name}
                      maxLength={PLAN_NAME_CHARS}
                      placeholder="Name, z. B. Turm"
                      onInput={(e) => setName((e.target as HTMLInputElement).value)}
                      onKeyDown={(e) => e.key === 'Enter' && void save()}
                    />
                  </label>
                  <div class="row">
                    <button class="btn primary" type="button" onClick={() => void save()}>
                      <PixelText text="Speichern" px={2} />
                    </button>
                    <button
                      class="btn"
                      type="button"
                      onClick={() => {
                        if (tool) tool.a = tool.b = null;
                        setDraft(null);
                      }}
                    >
                      <PixelText text="Verwerfen" px={2} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
        {online && (
          <div class="tabs">
            <button class={`btn small ${tab === 'eigene' ? 'primary' : ''}`} type="button" onClick={() => setTab('eigene')}>
              Meine Pläne
            </button>
            <button class={`btn small ${tab === 'toki' ? 'primary' : ''}`} type="button" onClick={() => setTab('toki')}>
              Von anderen
            </button>
          </div>
        )}
        <div class="plan-body">
          {tab === 'toki' ? (
            <Community
              onSaved={(p) => {
                setTab('eigene');
                void reload(p.id);
              }}
            />
          ) : (
            <>
              {current && currentPlan && (
                <div class="plan-detail">
                  <PlanPicture plan={currentPlan} w={280} h={200} />
                  <div>
                    <h3 class="subtitle">{current.name}</h3>
                    <p class="hint">{`${size(current)} · ${current.blocks} Blöcke${current.from ? ' · Vorlage von Toki' : ''}${current.shared ? ' · geteilt' : ''}`}</p>
                    <Materials plan={currentPlan} />
                    <div class="plan-actions">
                      <button class="btn small primary" type="button" disabled={!currentGame()} title={currentGame() ? undefined : 'Öffne zuerst eine Welt'} onClick={() => currentGame()?.usePlan(current.name, current.text, currentPlan)}>
                        Einsetzen
                      </button>
                      {shareState.value === 'ready' && !current.shared && (
                        <button class="btn small" type="button" disabled={sharing} onClick={() => void share(current, currentPlan)}>
                          {sharing ? 'Wird geteilt …' : 'Auf Toki teilen'}
                        </button>
                      )}
                      {current.shared && (
                        <button class="btn small" type="button" onClick={() => void unshare(current)}>
                          Nicht mehr teilen
                        </button>
                      )}
                      <button class="btn small" type="button" onClick={() => download(current)}>
                        Als Datei
                      </button>
                      <button class="btn small danger" type="button" onClick={() => void remove(current)}>
                        {confirm === current.id ? 'Wirklich löschen?' : 'Löschen'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {plans && plans.length === 0 && !draft && (
                <p class="hint">
                  Noch keine Baupläne. Stelle das Werkzeug «Bauplan» her (Papier, Kohle, Stock) und klicke mit rechts auf zwei gegenüberliegende Ecken eines Bauwerks.
                </p>
              )}
              <div class="plan-grid">
                {plans?.map((p) => (
                  <PlanCard key={p.id} plan={p} active={p.id === picked} onPick={() => (setPicked(p.id), setConfirm(''))} />
                ))}
              </div>
            </>
          )}
        </div>
        <div class="row">
          <button class="btn primary" type="button" onClick={closePlans}>
            <PixelText text={currentGame() ? 'Weiterspielen' : 'Zurück'} px={2} />
          </button>
          <button class="btn" type="button" onClick={() => file.current?.click()}>
            <PixelText text="Datei öffnen" px={2} />
          </button>
          <input ref={file} type="file" accept=".bcplan,application/json" hidden onChange={(e) => void read((e.target as HTMLInputElement).files?.[0])} />
        </div>
      </div>
    </div>
  );
}

function PlanCard({ plan, active, onPick }: { plan: StoredPlan; active: boolean; onPick: () => void }) {
  const [b] = useState(() => readPlan(plan));
  if (!b) return null;
  return (
    <button type="button" class={`plan-card ${active ? 'active' : ''}`} onClick={onPick}>
      <PlanPicture plan={b} w={150} h={104} />
      <b>{plan.name}</b>
      <small>{`${size(plan)} · ${plan.blocks} Blöcke`}</small>
    </button>
  );
}

/** Balken, solange ein Plan gebaut wird. */
export function BuildBar({ info }: { info: { name: string; done: number; total: number } }) {
  return (
    <div class="build-bar">
      <span>{`${info.name}: ${info.done} / ${info.total}`}</span>
      <i style={{ width: `${(info.done / Math.max(1, info.total)) * 100}%` }} />
    </div>
  );
}
