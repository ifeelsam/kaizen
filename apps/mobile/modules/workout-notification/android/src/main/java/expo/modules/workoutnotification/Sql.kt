package expo.modules.workoutnotification

/** The little SQL the live workout needs, so the same code runs on the phone (AppDatabase) and in JVM tests. */
internal interface Sql {
  fun all(sql: String, vararg args: Any?): List<Map<String, Any?>>
  fun run(sql: String, vararg args: Any?)

  /** All of `block` lands or none of it does. */
  fun <T> transaction(block: () -> T): T {
    run("BEGIN IMMEDIATE")
    try {
      val out = block()
      run("COMMIT")
      return out
    } catch (e: Throwable) {
      try { run("ROLLBACK") } catch (_: Throwable) {}
      throw e
    }
  }
}

internal fun Map<String, Any?>.text(key: String) = this[key] as? String
internal fun Map<String, Any?>.long(key: String) = (this[key] as? Number)?.toLong() ?: 0L
internal fun Map<String, Any?>.int(key: String) = long(key).toInt()
internal fun Map<String, Any?>.double(key: String) = (this[key] as? Number)?.toDouble() ?: 0.0
