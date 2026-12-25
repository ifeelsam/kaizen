package expo.modules.workoutnotification

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.sql.Connection
import java.sql.DriverManager

private class JdbcSql(val c: Connection) : Sql {
  override fun all(sql: String, vararg args: Any?): List<Map<String, Any?>> = c.prepareStatement(sql).use { st ->
    args.forEachIndexed { i, a -> st.setObject(i + 1, a) }
    val r = st.executeQuery()
    val out = mutableListOf<Map<String, Any?>>()
    while (r.next()) out += (1..r.metaData.columnCount).associate { r.metaData.getColumnLabel(it) to r.getObject(it) }
    out
  }

  override fun run(sql: String, vararg args: Any?) = c.prepareStatement(sql).use { st ->
    args.forEachIndexed { i, a -> st.setObject(i + 1, a) }
    st.execute()
    Unit
  }
}

/** On the app's real schema (src/workout/nativeSchema.test.ts writes schema.sql from the migrations). */
class LiveWorkoutTest {
  private val now = 1_800_000_000_000
  private lateinit var db: Sql

  @Before fun open() {
    db = JdbcSql(DriverManager.getConnection("jdbc:sqlite::memory:"))
    javaClass.getResource("/schema.sql")!!.readText().split(";\n").filter { it.isNotBlank() }.forEach { db.run(it) }
    insert("profile", "p", "default_rest_s" to 90)
    for ((id, name) in listOf("rdl" to "Romanian deadlift", "ext" to "Leg extension")) insertRow("exercises", mapOf("id" to id, "name" to name))
  }

  /** Fills any other NOT NULL column that has no default, so the test only says what matters. */
  private fun insertRow(table: String, values: Map<String, Any?>) {
    val rest = db.all("PRAGMA table_info($table)").filter { it.int("notnull") == 1 && it["dflt_value"] == null && it.text("name") !in values }
    val all = values + rest.associate { it.text("name")!! to if (it.text("type") == "TEXT") "" else 0 }
    db.run("INSERT INTO $table (${all.keys.joinToString()}) VALUES (${all.keys.joinToString { "?" }})", *all.values.toTypedArray())
  }

  private fun insert(table: String, id: String, vararg values: Pair<String, Any?>) = insertRow(table, mapOf("id" to id, "updated_at" to 1L, "deleted" to 0) + values)

  private fun session(id: String, status: String, startedAt: Long, vararg sets: Triple<String, Double, Int>, endedAt: Long? = null) {
    insert("sessions", id, "name" to "Legs", "status" to status, "started_at" to startedAt, "ended_at" to endedAt, "date" to "2026-12-15")
    sets.forEachIndexed { i, (ex, kg, reps) ->
      val position = sets.map { it.first }.distinct().indexOf(ex)
      insert("sets", "$id-$i", "session_id" to id, "exercise_id" to ex, "position" to position, "set_index" to i, "weight_kg" to kg, "reps" to reps, "done_at" to if (status == "done") startedAt else null)
    }
  }

  private fun legs() = session("s", "active", now - 31 * 60_000, Triple("rdl", 60.0, 9), Triple("rdl", 60.0, 9), Triple("ext", 45.0, 12))
  private fun read(at: Long = now) = LiveWorkout.read(db, at)!!
  private fun press(b: Button, at: Long): Boolean = read(at).let { LiveWorkout.press(db, b, it.buttons, it.setId, at) }

  @Test fun nothingRunning() {
    assertNull(LiveWorkout.read(db, now))
    session("old", "done", now - 1e6.toLong(), Triple("rdl", 60.0, 8))
    assertNull(LiveWorkout.read(db, now))
  }

  @Test fun startsFromLastTime() {
    session("old", "done", now - 1e9.toLong(), Triple("rdl", 60.0, 8))
    legs()
    read().let {
      assertEquals(Phase.LIFTING, it.phase)
      assertEquals("60 kg × 8", it.load)
      assertEquals("60×8", it.chip)
      assertEquals("Set 1 of 2, last time 8", it.detail)
      assertFalse(it.lime)
    }
    press(Button.MORE, now)
    assertEquals("New best if you get it", read().detail)
    assertTrue(read().lime)
    press(Button.LESS, now); press(Button.LESS, now)
    assertEquals(7, read().reps)
  }

  @Test fun onlyClaimsABestThatCountsAsOne() {
    session("best", "done", now - 2e9.toLong(), Triple("rdl", 60.0, 11))
    session("old", "done", now - 1e9.toLong(), Triple("rdl", 60.0, 8))
    legs()
    repeat(3) { press(Button.MORE, now) }
    assertEquals(11, read().reps)
    assertFalse(read().newBest)
    press(Button.MORE, now)
    assertTrue(read().newBest)
  }

  @Test fun firstTimeHasNothingToBeat() {
    legs()
    press(Button.MORE, now)
    assertFalse(read().newBest)
    assertEquals("Set 1 of 2", read().detail)
  }

  @Test fun repsStopAtOne() {
    legs()
    repeat(20) { press(Button.LESS, now) }
    assertEquals(1, read().reps)
  }

  @Test fun doneLogsQueuesAndRests() {
    legs()
    db.run("UPDATE sets SET updated_at = ? WHERE id = 's-0'", now + 5000) // the clock went back since
    assertTrue(press(Button.GO, now))
    val row = db.all("SELECT * FROM sets WHERE id = 's-0'").first()
    assertEquals(now, row.long("done_at"))
    assertEquals(now + 5001, row.long("updated_at"))
    assertEquals(listOf(mapOf("table_name" to "sets", "row_id" to "s-0", "queued_at" to now + 5001)), db.all("SELECT table_name, row_id, queued_at FROM outbox"))
    read(now + 1000).let {
      assertEquals(Phase.RESTING, it.phase)
      assertEquals(now + 90_000, it.restEndsAt)
      assertEquals("Then 60 kg × 9, set 2 of 2", it.detail)
    }
  }

  @Test fun restEndsThenGoesQuiet() {
    legs()
    press(Button.GO, now)
    assertEquals(Phase.RESTING, read(now + 89_999).phase)
    read(now + 90_000).let { assertEquals(Phase.READY, it.phase); assertEquals("Rest over. Set 2 of 2", it.detail); assertTrue(it.lime) }
    assertEquals(Phase.LIFTING, read(now + 98_000).phase)
  }

  @Test fun restButtons() {
    legs()
    press(Button.GO, now)
    press(Button.MORE, now + 1000)
    assertEquals(now + 105_000, read(now + 1000).restEndsAt)
    assertEquals(104_000, read(now + 1000).restTotalMs)
    press(Button.LESS, now + 1000)
    assertEquals(now + 90_000, read(now + 1000).restEndsAt)
    press(Button.LESS, now + 80_000)
    assertEquals(Phase.READY, read(now + 80_000).phase)
  }

  @Test fun skipIsNotRestOver() {
    legs()
    press(Button.GO, now)
    press(Button.GO, now + 5000)
    assertEquals(Phase.LIFTING, read(now + 5000).phase)
  }

  @Test fun aSecondTapDoesNothing() {
    legs()
    assertTrue(press(Button.GO, now))
    assertFalse(press(Button.GO, now + 599)) // would skip the rest
    assertEquals(Phase.RESTING, read(now + 599).phase)
    assertTrue(press(Button.GO, now + 700)) // skip
    assertFalse(press(Button.GO, now + 900)) // would log a set nobody did
    assertEquals(1, read(now + 900).setsDone)
  }

  @Test fun aPressOnAnOldNotificationIsDropped() {
    legs()
    val seen = read()
    press(Button.GO, now)
    assertFalse(LiveWorkout.press(db, Button.GO, seen.buttons, seen.setId, now + 200_000)) // resting is long over, another set is up
    assertFalse(LiveWorkout.press(db, Button.LESS, "rest", "s-1", now + 200_000)) // −15 s must not become −1 rep
    assertEquals(1, read(now + 200_000).setsDone)
  }

  @Test fun theRestAlreadyShowsTheNextExercise() {
    legs()
    press(Button.GO, now); press(Button.GO, now + 1000); press(Button.GO, now + 2000)
    read(now + 3000).let {
      assertEquals(Phase.RESTING, it.phase)
      assertEquals("Leg extension", it.title)
      assertEquals("Then 45 kg × 12, set 1 of 1", it.detail)
    }
  }

  @Test fun staysOnAnExerciseChosenOutOfOrder() {
    session("s", "active", now, Triple("rdl", 60.0, 8), Triple("ext", 45.0, 12), Triple("ext", 45.0, 12))
    LiveWorkout.put(db, "draft", JSONObject().put("setId", "s-1").put("weightKg", 50.0).put("reps", 10).put("at", now))
    assertEquals("50 kg × 10", read().load)
    press(Button.GO, now)
    assertEquals("s-2", read(now).setId)
    assertEquals("50 kg × 10", read(now).load)
    press(Button.GO, now + 1000); press(Button.GO, now + 2000)
    assertEquals("s-0", read(now + 2000).setId)
  }

  @Test fun theRestLengthOfThisWorkout() {
    legs()
    LiveWorkout.put(db, "rest_length", JSONObject().put("sessionId", "s").put("ms", 150_000))
    press(Button.GO, now)
    assertEquals(now + 150_000, read(now).restEndsAt)
  }

  @Test fun theLastSetFinishesTheWorkout() {
    session("old", "done", now - 1e9.toLong(), Triple("rdl", 60.0, 8), Triple("ext", 45.0, 12))
    session("s", "active", now - 52 * 60_000, Triple("rdl", 60.0, 9), Triple("ext", 45.0, 12))
    press(Button.MORE, now); press(Button.GO, now)
    press(Button.GO, now + 1000); press(Button.GO, now + 2000)
    read(now + 3000).let {
      assertEquals(Phase.FINISHED, it.phase)
      assertEquals("Legs, finished", it.title)
      assertEquals("2 sets, 1 new best", it.detail)
      assertEquals(52, it.minutes)
      assertFalse(it.lime)
    }
    val s = db.all("SELECT status, ended_at FROM sessions WHERE id = 's'").first()
    assertEquals("done", s.text("status"))
    assertEquals(now + 2000, s.long("ended_at"))
    assertEquals(1, db.all("SELECT * FROM outbox WHERE table_name = 'sessions' AND row_id = 's'").size)
    assertNull(LiveWorkout.read(db, now + 62_001))
  }

  @Test fun aReopenedWorkoutKeepsItsLength() {
    session("s", "active", now - 1e8.toLong(), Triple("rdl", 60.0, 8), endedAt = now - 1e8.toLong() + 45 * 60_000)
    db.run("UPDATE sets SET done_at = 1")
    assertEquals(Phase.WRAP, read().phase)
    assertEquals(45, read().minutes)
    assertTrue(press(Button.GO, now))
    assertEquals(45, read(now).minutes)
  }

  @Test fun numbers() {
    assertEquals("62.5", weightText(62.5, false))
    assertEquals("100", weightText(100.0, false))
    assertEquals("135", weightText(61.235, true))
    legs()
    db.run("UPDATE sets SET weight_kg = 102.5, reps = 12")
    assertEquals("×12", read().chip) // the status bar cuts "102.5×12"
    db.run("UPDATE sets SET weight_kg = 0")
    assertEquals("12 reps", read().load)
  }

  @Test fun aFailedWriteLeavesNothingBehind() {
    legs()
    db.run("DROP TABLE outbox")
    assertTrue(runCatching { press(Button.GO, now) }.isFailure)
    assertEquals(0, read().setsDone)
    assertEquals(Phase.LIFTING, read().phase)
  }
}
