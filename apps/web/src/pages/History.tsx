import { addMonths, localDate, monthCells, monthStartOf } from '@fitness/stats';
import { useMemo, useState } from 'react';
import { derivedDay, monthMarks } from '../derive';
import { longDate, monthName, weight } from '../format';
import type { Model } from '../model';

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function History({ model, names }: { model: Model; names: Map<string, string> }) {
  const today = localDate(new Date());
  const [month, setMonth] = useState(monthStartOf(today));
  const [sel, setSel] = useState(today);
  const marks = useMemo(() => monthMarks(model, month), [model, month]);
  const day = useMemo(() => derivedDay(model, sel), [model, sel]);
  const name = (id: string) => names.get(id) ?? id;

  return (
    <div className="grid cols" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
      <div className="card stack">
        <div className="row between">
          <h2 style={{ margin: 0 }}>{monthName(month)}</h2>
          <div className="row">
            <button className="secondary" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}>‹</button>
            <button className="secondary" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}>›</button>
          </div>
        </div>
        <div className="cal">
          {DOW.map((d, i) => <div key={i} className="dow">{d}</div>)}
          {monthCells(month).map((d, i) =>
            d === null ? (
              <div key={i} className="day empty" />
            ) : (
              <button key={d} className={`day${d === sel ? ' sel' : ''}${d === today ? ' today' : ''}`} style={{ background: 'var(--deep)' }} onClick={() => setSel(d)} aria-label={d}>
                {Number(d.slice(8))}
                <span className="dots">
                  {marks.get(d)?.workout ? <span className="dot w" title="Workout" /> : null}
                  {marks.get(d)?.meals ? <span className="dot m" title="Meals" /> : null}
                </span>
              </button>
            ),
          )}
        </div>
        <p className="muted"><span className="dot w" style={{ display: 'inline-block' }} /> workout &nbsp; <span className="dot m" style={{ display: 'inline-block' }} /> meals logged</p>
      </div>

      <div className="stack">
        <h2 style={{ margin: 0 }}>{longDate(sel)}</h2>
        {day.sessions.length === 0 && day.meals.count === 0 && !day.weighIn ? <p className="muted">Nothing logged this day.</p> : null}
        {day.sessions.map((s) => (
          <div key={s.id} className="card stack">
            <div className="row between">
              <h2 style={{ margin: 0 }}>{s.name}</h2>
              <span className="muted">{s.durationMin !== null ? `${s.durationMin} min · ` : ''}{s.setsDone} sets · {weight(s.volumeKg, model.units)}</span>
            </div>
            {s.records.map((r, i) => (
              <div key={i}><span className="chip">Record</span> {name(r.exerciseId)}: {r.kind === 'reps' ? `${r.reps} reps at ${weight(r.weightKg, model.units)} (+${r.change})` : `${weight(r.weightKg, model.units)} × ${r.reps} (+${weight(r.change, model.units)}${r.kind === 'e1rm' ? ' est. 1RM' : ''})`}</div>
            ))}
            <table>
              <tbody>
                {s.exercises.map((e) => (
                  <tr key={e.exerciseId}>
                    <td>{name(e.exerciseId)}</td>
                    <td className="sets">{e.sets.map((x, i) => <span key={i}>{i ? ' · ' : ''}{x.isWarmup ? 'warm-up ' : ''}{weight(x.weightKg, model.units).replace(/ (kg|lb)$/, '')}×{x.reps}</span>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        {day.meals.count > 0 ? (
          <div className="card stack">
            <div className="row between">
              <h2 style={{ margin: 0 }}>Meals</h2>
              <span className="muted">{Math.round(day.meals.kcal)} kcal · {Math.round(day.meals.protein)} g protein</span>
            </div>
            <table>
              <tbody>
                {day.meals.items.map((i, k) => (
                  <tr key={k}><td className="muted">{i.slot ?? ''}</td><td>{i.name}</td><td className="num">{Math.round(i.kcal)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {day.weighIn ? <div className="card row between"><h2 style={{ margin: 0 }}>Weigh-in</h2><span>{weight(day.weighIn.weightKg, model.units)}</span></div> : null}
      </div>
    </div>
  );
}
