package expo.modules.workoutnotification

import org.json.JSONObject
import java.math.BigDecimal
import java.math.RoundingMode

internal enum class Phase { LIFTING, RESTING, READY, WRAP, FINISHED }

internal enum class Button { LESS, MORE, GO }

/** The running workout as the notification, the lock screen and the island show it: one set, its numbers, and the rest. */
internal data class Live(
  val phase: Phase,
  val sessionId: String,
  val sessionName: String,
  val setId: String?,
  val exerciseId: String?,
  val exercise: String,
  val setNumber: Int,
  val setCount: Int,
  val setsDoneHere: Int,
  val weightKg: Double,
  val reps: Int,
  /** This set last time, if there was one. */
  val last: Lift?,
  val newBest: Boolean,
  val restEndsAt: Long,
  val restTotalMs: Long,
  val startedAt: Long,
  /** The workout's length so far, or in the end. */
  val elapsedMs: Long,
  val setsDone: Int,
  val newBests: Int,
  val imperial: Boolean,
  /** When a finished workout leaves the screen. */
  val until: Long,
) {
  /** Which three buttons are showing. A press carries it, so a press on an old notification never does something else. */
  val buttons: String
    get() = when (phase) { Phase.RESTING -> "rest"; Phase.LIFTING, Phase.READY -> "set"; Phase.WRAP -> "wrap"; Phase.FINISHED -> "done" }

  val minutes: Int get() = maxOf(1, Math.round(elapsedMs / 60_000.0).toInt())
  val unit: String get() = if (imperial) "lb" else "kg"
  val weight: String get() = weightText(weightKg, imperial)
  val bodyweight: Boolean get() = weightKg == 0.0

  /** "60 kg × 8", or "8 reps" with no weight. */
  val load: String get() = if (bodyweight) "$reps reps" else "$weight $unit × $reps"
  val compact: String get() = if (bodyweight) "$reps reps" else "$weight × $reps"

  /** For the status bar, which cuts anything of 7 characters or more. */
  val chip: String get() = if (bodyweight) "×$reps" else "$weight×$reps".takeIf { it.length < 7 } ?: "×$reps"

  val title: String get() = if (phase == Phase.FINISHED) "$sessionName, finished" else if (phase == Phase.WRAP) sessionName else exercise

  val detail: String
    get() = when (phase) {
      Phase.FINISHED -> plural(setsDone, "set") + if (newBests > 0) ", " + plural(newBests, "new best") else ""
      Phase.WRAP -> "All sets done"
      Phase.RESTING -> "Then $load, set $setNumber of $setCount"
      Phase.READY -> "Rest over. Set $setNumber of $setCount"
      Phase.LIFTING -> if (newBest) "New best if you get it" else "Set $setNumber of $setCount$lastTime"
    }

  private val lastTime: String
    get() = when {
      last == null -> ""
      last.weightKg == weightKg -> ", last time ${last.reps}"
      last.weightKg == 0.0 -> ", last time ${last.reps} reps"
      else -> ", last time ${weightText(last.weightKg, imperial)} × ${last.reps}"
    }

  /** Lime is only ever "your move" or "a new best". */
  val lime: Boolean get() = phase == Phase.READY || (phase == Phase.LIFTING && newBest)
}

internal data class Lift(val weightKg: Double, val reps: Int)

private fun plural(n: Int, word: String) = "$n $word" + if (n == 1) "" else "s"

/** As on the screens (src/units/convert.ts): kg to two decimals, pounds to one, no trailing zeros. */
internal fun weightText(kg: Double, imperial: Boolean): String =
  BigDecimal(if (imperial) kg * 2.20462262185 else kg).setScale(if (imperial) 1 else 2, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()

/**
 * The live workout, straight from the app's database, and what its three buttons do. It needs no JavaScript, so a button on the
 * lock screen works with the app closed. The same rules as src/workout (cursor.ts, db.ts) and the records in packages/stats.
 */
internal object LiveWorkout {
  const val READY_MS = 8_000L
  const val FINISHED_MS = 60_000L
  private const val DOUBLE_TAP_MS = 600L
  private const val STEP_MS = 15_000L

  private class SetRow(r: Map<String, Any?>) {
    val id = r.text("id")!!
    val exerciseId = r.text("exercise_id")!!
    val exercise = r.text("name") ?: exerciseId
    val position = r.int("position")
    val planned = Lift(r.double("weight_kg"), r.int("reps"))
    val doneAt = (r["done_at"] as? Number)?.toLong()
  }

  fun read(db: Sql, now: Long): Live? {
    val imperial = db.all("SELECT units FROM profile WHERE deleted = 0 LIMIT 1").firstOrNull()?.text("units") == "imperial"
    val s = db.all("SELECT id, name, started_at, ended_at FROM sessions WHERE deleted = 0 AND status = 'active' ORDER BY started_at DESC LIMIT 1").firstOrNull()
      ?: return finished(db, now, imperial)
    val sessionId = s.text("id")!!
    val sets = sets(db, sessionId)
    val draft = state(db, "draft")
    val current = sets.find { it.doneAt == null && it.id == draft?.optString("setId") } ?: sets.find { it.doneAt == null }
    val elapsed = maxOf(0, ((s["ended_at"] as? Number)?.toLong() ?: now) - s.long("started_at"))
    val here = sets.filter { it.position == current?.position }
    val index = here.indexOf(current)
    val last = current?.let { lastTime(db, it.exerciseId, index) }
    val numbers = when {
      current == null -> Lift(0.0, 0)
      draft?.optString("setId") == current.id -> Lift(draft.optDouble("weightKg", current.planned.weightKg), draft.optInt("reps", current.planned.reps))
      else -> startFrom(current, here, last)
    }
    val rest = state(db, "rest")
    val endsAt = rest?.optLong("endAt") ?: 0
    val phase = when {
      current == null -> Phase.WRAP
      endsAt > now -> Phase.RESTING
      endsAt > now - READY_MS -> Phase.READY
      else -> Phase.LIFTING
    }
    return Live(
      phase, sessionId, s.text("name") ?: "Workout", current?.id, current?.exerciseId, current?.exercise ?: "", index + 1, here.size, here.count { it.doneAt != null },
      numbers.weightKg, numbers.reps, last, current != null && beats(numbers, history(db, current.exerciseId, sessionId)),
      if (phase == Phase.RESTING || phase == Phase.READY) endsAt else 0, rest?.optLong("totalMs") ?: 0,
      s.long("started_at"), elapsed, sets.count { it.doneAt != null }, 0, imperial, 0,
    )
  }

  /**
   * Presses a button. `buttons` and `setId` are what the person was looking at: if the workout has moved on since, the press is
   * dropped. True if anything changed.
   */
  fun press(db: Sql, button: Button, buttons: String, setId: String?, now: Long): Boolean = db.transaction {
    val live = read(db, now)
    if (live == null || live.phase == Phase.FINISHED || live.buttons != buttons || live.setId != setId) return@transaction false
    if (button == Button.GO) {
      // Two quick taps are one: the second would log the next set, or skip the rest the first one started.
      val since = now - (state(db, "live_go")?.optLong("at") ?: 0)
      if (since in 0 until DOUBLE_TAP_MS) return@transaction false
      put(db, "live_go", JSONObject().put("at", now))
    }
    when (live.phase) {
      Phase.RESTING -> when (button) {
        Button.GO -> clear(db, "rest")
        else -> {
          val endAt = maxOf(now, live.restEndsAt + if (button == Button.MORE) STEP_MS else -STEP_MS)
          put(db, "rest", JSONObject().put("endAt", endAt).put("totalMs", maxOf(live.restTotalMs, endAt - now)))
        }
      }
      Phase.LIFTING, Phase.READY -> when (button) {
        Button.GO -> log(db, live, now)
        else -> putDraft(db, live.setId!!, Lift(live.weightKg, (live.reps + if (button == Button.MORE) 1 else -1).coerceIn(1, 1000)), now)
      }
      Phase.WRAP -> if (button == Button.GO) finish(db, live.sessionId, now) else return@transaction false
      Phase.FINISHED -> return@transaction false
    }
    true
  }

  private fun log(db: Sql, live: Live, now: Long) {
    if (!live.weightKg.isFinite() || live.weightKg !in 0.0..1000.0 || live.reps !in 0..1000) return
    touch(db, "sets", live.setId!!, now, "weight_kg = ?, reps = ?, done_at = ?", live.weightKg, live.reps, now)
    val sets = sets(db, live.sessionId)
    val logged = sets.first { it.id == live.setId }
    // Stay on this exercise while it has sets left, even if an earlier one was skipped.
    val next = sets.find { it.doneAt == null && it.position == logged.position } ?: sets.find { it.doneAt == null }
    if (next == null) return finish(db, live.sessionId, now)
    val here = sets.filter { it.position == next.position }
    putDraft(db, next.id, startFrom(next, here, lastTime(db, next.exerciseId, here.indexOf(next))), now)
    val ms = restLength(db, live.sessionId)
    if (ms > 0) put(db, "rest", JSONObject().put("endAt", now + ms).put("totalMs", ms)) else clear(db, "rest")
  }

  private fun finish(db: Sql, sessionId: String, now: Long) {
    val s = db.all("SELECT started_at, ended_at FROM sessions WHERE id = ?", sessionId).first()
    // A reopened workout keeps the end time it first had.
    touch(db, "sessions", sessionId, now, "status = 'done', ended_at = ?", (s["ended_at"] as? Number)?.toLong() ?: maxOf(now, s.long("started_at")))
    clear(db, "rest")
    clear(db, "draft")
    put(db, "live_finished", JSONObject().put("sessionId", sessionId).put("until", now + FINISHED_MS))
  }

  private fun finished(db: Sql, now: Long, imperial: Boolean): Live? {
    val f = state(db, "live_finished") ?: return null
    if (f.optLong("until") <= now) return null
    val id = f.optString("sessionId")
    val s = db.all("SELECT name, started_at, ended_at FROM sessions WHERE id = ? AND deleted = 0 AND status = 'done'", id).firstOrNull() ?: return null
    val started = s.long("started_at")
    val done = sets(db, id).filter { it.doneAt != null }
    val bests = done.groupBy { it.exerciseId }.count { (exercise, lifts) ->
      val before = history(db, exercise, null, started)
      lifts.any { beats(it.planned, before) }
    }
    val lastSet = done.maxByOrNull { it.doneAt!! }
    return Live(
      Phase.FINISHED, id, s.text("name") ?: "Workout", null, lastSet?.exerciseId, lastSet?.exercise ?: "", 0, 0, 0, 0.0, 0, null, false, 0, 0,
      started, maxOf(0, s.long("ended_at") - started), done.size, bests, imperial, f.optLong("until"),
    )
  }

  private fun sets(db: Sql, sessionId: String) = db.all(
    "SELECT s.id, s.exercise_id, x.name, s.position, s.weight_kg, s.reps, s.done_at FROM sets s LEFT JOIN exercises x ON x.id = s.exercise_id " +
      "WHERE s.session_id = ? AND s.deleted = 0 ORDER BY s.position, s.set_index",
    sessionId,
  ).map { SetRow(it) }

  /** cursor.ts `startFrom`: what you just lifted, else this set last time at the same weight, else the plan. */
  private fun startFrom(set: SetRow, here: List<SetRow>, last: Lift?): Lift =
    here.lastOrNull { it.doneAt != null }?.planned
      ?: if (last != null && last.weightKg == set.planned.weightKg && last.reps > 0) set.planned.copy(reps = last.reps) else set.planned

  /** The same set of the most recent finished workout with this exercise, or its last set if it had fewer. */
  private fun lastTime(db: Sql, exerciseId: String, index: Int): Lift? {
    val rows = db.all(
      "SELECT s.session_id, s.weight_kg, s.reps FROM sets s JOIN sessions x ON x.id = s.session_id WHERE s.deleted = 0 AND x.deleted = 0 AND x.status = 'done' " +
        "AND s.done_at IS NOT NULL AND s.is_warmup = 0 AND s.exercise_id = ? ORDER BY x.started_at DESC, s.session_id, s.set_index LIMIT 50",
      exerciseId,
    )
    val latest = rows.takeWhile { it["session_id"] == rows[0]["session_id"] }
    return (latest.getOrNull(index) ?: latest.lastOrNull())?.let { Lift(it.double("weight_kg"), it.int("reps")) }
  }

  /** Every logged set of an exercise in finished workouts, plus the running one's (`with`), or only those before `before`. */
  private fun history(db: Sql, exerciseId: String, with: String?, before: Long = Long.MAX_VALUE) = db.all(
    "SELECT s.weight_kg, s.reps FROM sets s JOIN sessions x ON x.id = s.session_id WHERE s.deleted = 0 AND x.deleted = 0 AND s.done_at IS NOT NULL " +
      "AND s.is_warmup = 0 AND s.reps > 0 AND s.exercise_id = ? AND ((x.status = 'done' AND x.started_at < ?) OR x.id = ?)",
    exerciseId, before, with,
  ).map { Lift(it.double("weight_kg"), it.int("reps")) }

  /** records.ts `newRecords`: heavier than ever, more reps at a weight used before, or a better estimated one-rep max. */
  private fun beats(lift: Lift, history: List<Lift>): Boolean {
    if (history.isEmpty() || lift.reps <= 0) return false
    if (lift.weightKg > history.maxOf { it.weightKg }) return true
    val here = history.filter { it.weightKg == lift.weightKg }
    if (here.isNotEmpty() && lift.reps > here.maxOf { it.reps }) return true
    val old = history.mapNotNull(::oneRepMax).maxOrNull()
    val new = oneRepMax(lift)
    return old != null && new != null && new > old + 1e-9
  }

  private fun oneRepMax(l: Lift): Double? =
    if (l.weightKg <= 0 || l.reps > 12) null else if (l.reps == 1) l.weightKg else l.weightKg * (1 + l.reps / 30.0)

  private fun restLength(db: Sql, sessionId: String): Long {
    state(db, "rest_length")?.let { if (it.optString("sessionId") == sessionId) return it.optLong("ms") }
    return (db.all("SELECT default_rest_s FROM profile WHERE deleted = 0 LIMIT 1").firstOrNull()?.long("default_rest_s") ?: 90) * 1000
  }

  /** store.ts `touch`: updated_at only moves forward, and the row is queued for the server in the same transaction. */
  private fun touch(db: Sql, table: String, id: String, now: Long, set: String, vararg args: Any?) {
    val at = maxOf(now, db.all("SELECT updated_at FROM $table WHERE id = ?", id).first().long("updated_at") + 1)
    db.run("UPDATE $table SET $set, updated_at = ? WHERE id = ?", *args, at, id)
    db.run("INSERT INTO outbox (table_name, row_id, queued_at) VALUES (?, ?, ?) ON CONFLICT (table_name, row_id) DO UPDATE SET queued_at = excluded.queued_at", table, id, at)
  }

  private fun putDraft(db: Sql, setId: String, lift: Lift, now: Long) =
    put(db, "draft", JSONObject().put("setId", setId).put("weightKg", lift.weightKg).put("reps", lift.reps).put("at", now))

  fun state(db: Sql, key: String): JSONObject? =
    db.all("SELECT value FROM local_state WHERE key = ?", key).firstOrNull()?.text("value")?.let { runCatching { JSONObject(it) }.getOrNull() }

  fun put(db: Sql, key: String, value: JSONObject) =
    db.run("INSERT INTO local_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, value.toString())

  private fun clear(db: Sql, key: String) = db.run("DELETE FROM local_state WHERE key = ?", key)
}
