import type { SyncRecord } from '@fitness/api';
import { draftProblem, LIMITS, localDate, MUSCLE_GROUPS, searchLibrary, topMuscleShares, weightedSets, type DraftDay, type DraftExercise, type LibraryExercise, type ProgramDraft } from '@fitness/stats';
import { useEffect, useMemo, useState } from 'react';
import { draftOf, programList, removeRecords, saveRecords, type ProgramSummary } from '../programs';
import type { Library } from '../api';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const LB = 2.20462262185;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

let dirty = false;
/** Asks before unsaved changes are lost. True when it is fine to leave the page. */
export const leaveOk = () => !dirty || confirm('Leave without saving? Your changes to this program will be lost.');

interface Props {
  records: SyncRecord[];
  library: Library;
  units: 'metric' | 'imperial';
  /** Sends the rows and reloads. Throws with a message when it fails. */
  push: (rows: SyncRecord[]) => Promise<void>;
}

/** Your programs, and the place to build one from scratch. Switching to one is done on the phone. */
export function Programs({ records, library, units, push }: Props) {
  const [draft, setDraft] = useState<ProgramDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const programs = useMemo(() => programList(records), [records]);

  if (draft) {
    return (
      <Editor
        initial={draft}
        library={library}
        units={units}
        onCancel={() => setDraft(null)}
        onSave={async (d) => {
          await push(saveRecords(records, d, Date.now(), localDate(new Date())));
          setSaved(d.id === undefined ? `${d.name.trim()} is saved. On your phone, open Train, tap the program name and choose "Use this".` : `${d.name.trim()} is saved. Your phone gets it on its next sync.`);
          setDraft(null);
        }}
      />
    );
  }

  const open = (id: string) => {
    setSaved(null);
    setError(null);
    setDraft(draftOf(records, id, library.exercises));
  };
  const remove = async (p: ProgramSummary) => {
    if (!confirm(`Remove ${p.name}? Workouts you did on it stay in your history.`)) return;
    setSaved(null);
    setError(null);
    try {
      await push(removeRecords(records, p.id, Date.now()));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="grid">
      <div className="row between wrap">
        <div>
          <h1>Programs</h1>
          <p>Build one here and it reaches your phone on the next sync.</p>
        </div>
        <button className="pink" onClick={() => { setSaved(null); setError(null); setDraft({ templateId: null, name: '', days: [] }); }}>Build your own</button>
      </div>
      {saved ? <div className="card notice" role="status">{saved}</div> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      {programs.length === 0 ? <div className="card"><p>No programs yet. Yours appear here once your phone has synced.</p></div> : null}
      <div className="grid cols">
        {programs.map((p) => (
          <div key={p.id} className="card stack">
            <div>
              {p.current ? <div className="eyebrow">You're on</div> : null}
              <h2 className="tight">{p.name}</h2>
              <p className="muted">{plural(p.days.length, 'day')} · {plural(p.exercises, 'exercise')}</p>
            </div>
            <div className="letters" aria-label={`Trains on ${p.days.map((d) => (d.weekday === null ? '' : DAYS[d.weekday])).join(', ')}`}>
              {DAYS.map((d, i) => <span key={d} className={p.days.some((x) => x.weekday === i) ? (p.current ? 'on now' : 'on') : ''}>{d[0]}</span>)}
            </div>
            <p>{p.days.map((d) => d.name).join(' · ')}</p>
            <div className="row" style={{ marginTop: 'auto' }}>
              <button className="secondary" onClick={() => open(p.id)}>Edit</button>
              {p.current ? null : <button className="danger" onClick={() => void remove(p)}>Remove</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Editor({ initial, library, units, onSave, onCancel }: { initial: ProgramDraft; library: Library; units: 'metric' | 'imperial'; onSave: (d: ProgramDraft) => Promise<void>; onCancel: () => void }) {
  const [draft, setDraft] = useState(initial);
  const [selected, setSelected] = useState<number | null>(initial.days[0]?.weekday ?? null);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(initial);

  useEffect(() => {
    dirty = changed;
    const warn = (e: BeforeUnloadEvent) => changed && e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => {
      dirty = false;
      removeEventListener('beforeunload', warn);
    };
  }, [changed]);

  const day = draft.days.find((d) => d.weekday === selected) ?? null;
  const setDays = (days: DraftDay[]) => {
    setError(null);
    setDraft({ ...draft, days: [...days].sort((a, b) => a.weekday - b.weekday) });
  };
  const patchDay = (patch: Partial<DraftDay>) => setDays(draft.days.map((d) => (d === day ? { ...d, ...patch } : d)));
  const patchExercise = (i: number, patch: Partial<DraftExercise>) => day && patchDay({ exercises: day.exercises.map((e, j) => (j === i ? { ...e, ...patch } : e)) });
  const move = (i: number, by: number) => {
    const list = [...day!.exercises];
    const [e] = list.splice(i, 1);
    list.splice(i + by, 0, e!);
    patchDay({ exercises: list });
  };
  const pickDay = (w: number) => {
    setSelected(w);
    if (draft.days.some((d) => d.weekday === w)) return;
    const letter = [...'ABCDEFG'].find((l) => !draft.days.some((d) => d.name === `Day ${l}`)) ?? 'A';
    setDays([...draft.days, { name: `Day ${letter}`, weekday: w, exercises: [] }]);
  };
  const removeDay = () => {
    if (!day || (day.exercises.length > 0 && !confirm(`Make ${DAYS[day.weekday]} a rest day? ${day.name} and its exercises leave the program.`))) return;
    const days = draft.days.filter((d) => d !== day);
    setDays(days);
    setSelected(days[0]?.weekday ?? null);
  };
  const add = (e: LibraryExercise) => day && patchDay({ exercises: [...day.exercises, { exerciseId: e.id, name: e.name, primary: e.primary, secondary: e.secondary, sets: 3, repMin: 8, repMax: 12, stepKg: 2.5 }] });
  const save = async () => {
    const problem = draftProblem(draft);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await onSave(draft);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const found = useMemo(() => searchLibrary(library.exercises, query, group, library.wellKnown), [library, query, group]);
  const chips = day ? topMuscleShares(weightedSets(day.exercises.filter((e) => e.sets > 0)), 3) : [];
  const free = DAYS.map((_, w) => w).filter((w) => !draft.days.some((d) => d.weekday === w));
  const full = !day || day.exercises.length >= LIMITS.exercises;
  const perKg = units === 'imperial' ? LB : 1;

  return (
    <div className="grid">
      <div className="savebar">
        <input className="title" aria-label="Program name" placeholder="Name your program" maxLength={LIMITS.name} autoFocus={initial.id === undefined} value={draft.name} onChange={(e) => { setError(null); setDraft({ ...draft, name: e.target.value }); }} />
        <button className="secondary" disabled={busy} onClick={() => leaveOk() && onCancel()}>Cancel</button>
        <button disabled={busy || !changed} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
        {error ? <p className="error" role="alert">{error}</p> : null}
      </div>

      <div className="week">
        {DAYS.map((name, w) => {
          const d = draft.days.find((x) => x.weekday === w);
          return (
            <button key={name} className={`${d ? 'has' : ''}${d && d === day ? ' sel' : ''}`} aria-pressed={!!d && d === day} aria-label={d ? `${name}: ${d.name}, ${plural(d.exercises.length, 'exercise')}` : `${name}: rest. Add a workout`} onClick={() => pickDay(w)}>
              <small>{name.slice(0, 3)}</small>
              <b>{d ? d.name || '–' : '+'}</b>
              <small>{d ? plural(d.exercises.length, 'exercise') : 'Rest'}</small>
            </button>
          );
        })}
      </div>

      {!day ? (
        <div className="card"><p>Click the days you want to train.</p></div>
      ) : (
        <div className="editor">
          <div className="card stack">
            <div>
              <div className="eyebrow">{DAYS[day.weekday]}</div>
              <input className="dayname" aria-label={`Name of ${DAYS[day.weekday]}`} placeholder="Name this day" maxLength={LIMITS.name} value={day.name} onChange={(e) => patchDay({ name: e.target.value })} />
              <div className="row wrap" style={{ gap: 6 }}>
                {chips.length > 0 ? chips.map((c) => <span key={c.muscle} className="tag">{cap(c.muscle)} {c.pct}%</span>) : <span className="muted">Pick exercises from the library.</span>}
              </div>
            </div>
            {day.exercises.length > 0 ? (
              <div className="exs">
                <div className="ex head" aria-hidden="true"><span>Exercise</span><span>Sets</span><span>Reps</span><span>Add ({units === 'imperial' ? 'lb' : 'kg'})</span><span /></div>
                {day.exercises.map((e, i) => (
                  <div key={e.exerciseId} className="ex">
                    <b>{e.name}</b>
                    <Num label={`${e.name}: sets`} value={e.sets} min={1} max={LIMITS.sets} onChange={(sets) => patchExercise(i, { sets })} />
                    <span className="reps">
                      <Num label={`${e.name}: fewest reps`} value={e.repMin} min={1} max={LIMITS.reps} onChange={(repMin) => patchExercise(i, { repMin })} />
                      –
                      <Num label={`${e.name}: most reps`} value={e.repMax} min={1} max={LIMITS.reps} onChange={(repMax) => patchExercise(i, { repMax })} />
                    </span>
                    <Num label={`${e.name}: weight to add when every set is hit`} value={Number((e.stepKg * perKg).toFixed(2))} min={0.25} max={100} step={0.25} onChange={(v) => patchExercise(i, { stepKg: Number((v / perKg).toFixed(3)) })} />
                    <span className="acts">
                      <button aria-label={`Move ${e.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                      <button aria-label={`Move ${e.name} down`} disabled={i === day.exercises.length - 1} onClick={() => move(i, 1)}>↓</button>
                      <button aria-label={`Remove ${e.name}`} onClick={() => patchDay({ exercises: day.exercises.filter((x) => x !== e) })}>×</button>
                    </span>
                  </div>
                ))}
                <p className="muted small">"Add" is how much heavier to go next time, once every set reaches the most reps.</p>
              </div>
            ) : null}
            <div className="row wrap foot">
              {free.length > 0 ? <span className="muted">Move to</span> : null}
              {free.map((w) => <button key={w} className="secondary slim" onClick={() => { patchDay({ weekday: w }); setSelected(w); }}>{DAYS[w]!.slice(0, 3)}</button>)}
              <button className="danger" style={{ marginLeft: 'auto' }} onClick={removeDay}>Make it a rest day</button>
            </div>
          </div>

          <div className="card stack library">
            <h2 className="tight">Add to {day.name || DAYS[day.weekday]}</h2>
            <input type="search" aria-label="Search exercises" placeholder="Name, muscle or equipment" value={query} onChange={(e) => setQuery(e.target.value)} />
            <div className="row wrap" style={{ gap: 6 }}>
              {[{ id: null, label: 'All' }, ...MUSCLE_GROUPS].map((g) => <button key={g.label} className={`slim ${group === g.id ? '' : 'secondary'}`} aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>{g.label}</button>)}
            </div>
            {full ? <p className="muted">That is as many exercises as one day can hold.</p> : null}
            <ul>
              {found.slice(0, 60).map((e) => {
                const here = day.exercises.some((x) => x.exerciseId === e.id);
                return (
                  <li key={e.id}>
                    <button disabled={here || full} onClick={() => add(e)}>
                      <span><b>{e.name}</b><small>{here ? 'Already in this day' : [e.primary.map(cap).join(', '), e.equipment ? cap(e.equipment) : ''].filter(Boolean).join(' · ')}</small></span>
                      <i aria-hidden="true">{here ? '✓' : '+'}</i>
                    </button>
                  </li>
                );
              })}
            </ul>
            {found.length === 0 ? <p className="muted">Nothing matches. Try fewer words or another muscle.</p> : found.length > 60 ? <p className="muted small">Showing 60 of {found.length}. Search to narrow it down.</p> : null}
          </div>
        </div>
      )}
    </div>
  );
}

/** A number box that may be empty while you type. Empty counts as "not a number", which Save explains. */
function Num({ label, value, onChange, ...rest }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number; step?: number }) {
  return <input className="n" type="number" inputMode="decimal" aria-label={label} value={Number.isNaN(value) ? '' : value} onChange={(e) => onChange(e.target.value === '' ? Number.NaN : Number(e.target.value))} {...rest} />;
}
