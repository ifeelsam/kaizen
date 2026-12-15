import { localDate } from '@fitness/stats';
import { useMemo } from 'react';
import { personalBests, streakOf, weeklyDone } from '../derive';
import { shortDate, weight } from '../format';
import type { Model } from '../model';

export function Streaks({ model, names }: { model: Model; names: Map<string, string> }) {
  const today = localDate(new Date());
  const streak = useMemo(() => streakOf(model, today), [model, today]);
  const weeks = useMemo(() => weeklyDone(model, today, 12), [model, today]);
  const bests = useMemo(() => [...personalBests(model).entries()].map(([id, r]) => ({ id, name: names.get(id) ?? id, r })).sort((a, b) => a.name.localeCompare(b.name)), [model, names]);
  const top = Math.max(1, ...weeks.map((w) => Math.max(w.done, w.planned)));

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="grid cols">
        <div className="card"><p className="muted">Current streak</p><div className="big">{streak.current}</div><p className="muted">{streak.current === 1 ? 'week' : 'weeks'} in a row</p></div>
        <div className="card"><p className="muted">Best streak</p><div className="big">{streak.best}</div><p className="muted">{streak.best === 1 ? 'week' : 'weeks'}</p></div>
      </div>
      {!model.program ? <p className="muted">No program yet, so there is no plan to measure weeks against.</p> : null}

      <div className="card stack">
        <h2 style={{ margin: 0 }}>Workouts per week</h2>
        <div className="bars">
          {weeks.map((w) => (
            <div className="bar" key={w.weekStart} title={`${w.done} of ${w.planned} planned`}>
              <div className="plan" style={{ height: `${(w.planned / top) * 100}%` }}>
                <div className="col" style={{ height: w.planned ? `${Math.min(100, (w.done / w.planned) * 100)}%` : '100%', width: '100%', display: w.done ? 'block' : 'none' }} />
              </div>
              <small>{shortDate(w.weekStart)}</small>
            </div>
          ))}
        </div>
        <p className="muted">Pink is what you finished, grey is what the plan asked for that week.</p>
      </div>

      <div className="card stack">
        <h2 style={{ margin: 0 }}>Personal records</h2>
        {bests.length === 0 ? <p className="muted">Records appear once you have finished a workout.</p> : (
          <table>
            <thead><tr><th>Exercise</th><th className="num">Heaviest</th><th className="num">Est. 1 rep max</th><th className="num">Set on</th></tr></thead>
            <tbody>
              {bests.map(({ id, name, r }) => (
                <tr key={id}>
                  <td>{name}</td>
                  <td className="num">{r.heaviest ? `${weight(r.heaviest.weightKg, model.units)} × ${r.heaviest.reps}` : '–'}</td>
                  <td className="num">{r.e1rm ? weight(r.e1rm.value, model.units) : '–'}</td>
                  <td className="num">{r.heaviest ? shortDate(r.heaviest.date) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
