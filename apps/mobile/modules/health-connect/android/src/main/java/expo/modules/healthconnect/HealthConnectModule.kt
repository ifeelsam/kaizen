package expo.modules.healthconnect

import android.content.Context
import android.content.Intent
import androidx.activity.result.contract.ActivityResultContract
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.changes.DeletionChange
import androidx.health.connect.client.changes.UpsertionChange
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.NutritionRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ChangesTokenRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.health.connect.client.units.Energy
import androidx.health.connect.client.units.Mass
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.reflect.KClass

/**
 * Health Connect for Kaizen. Thin on purpose: it maps Health Connect records to plain maps and back, and does no
 * syncing logic. All of that is in TypeScript (apps/mobile/src/health/sync.ts), where it is tested against a fake.
 *
 * Permission names the JS side uses: read:steps, read:weight, read:exercise, write:weight, write:exercise,
 * write:nutrition, read:background, read:history.
 */
class HealthConnectModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun client(): HealthConnectClient = HealthConnectClient.getOrCreate(context)

  private fun recordClass(type: String): KClass<out Record> = when (type) {
    "steps" -> StepsRecord::class
    "weight" -> WeightRecord::class
    "exercise" -> ExerciseSessionRecord::class
    "nutrition" -> NutritionRecord::class
    else -> throw IllegalArgumentException("unknown record type $type")
  }

  private val permissionNames: Map<String, String> by lazy {
    mapOf(
      "read:steps" to HealthPermission.getReadPermission(StepsRecord::class),
      "read:weight" to HealthPermission.getReadPermission(WeightRecord::class),
      "read:exercise" to HealthPermission.getReadPermission(ExerciseSessionRecord::class),
      "write:weight" to HealthPermission.getWritePermission(WeightRecord::class),
      "write:exercise" to HealthPermission.getWritePermission(ExerciseSessionRecord::class),
      "write:nutrition" to HealthPermission.getWritePermission(NutritionRecord::class),
      "read:background" to HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND,
      "read:history" to HealthPermission.PERMISSION_READ_HEALTH_DATA_HISTORY,
    )
  }

  private fun toJs(r: Record): Map<String, Any?>? {
    val origin = r.metadata.dataOrigin.packageName
    return when (r) {
      is StepsRecord -> mapOf("kind" to "steps", "id" to r.metadata.id, "start" to r.startTime.toEpochMilli(), "end" to r.endTime.toEpochMilli(), "count" to r.count, "origin" to origin)
      is WeightRecord -> mapOf("kind" to "weight", "id" to r.metadata.id, "time" to r.time.toEpochMilli(), "kg" to r.weight.inKilograms, "origin" to origin)
      is ExerciseSessionRecord -> mapOf("kind" to "exercise", "id" to r.metadata.id, "start" to r.startTime.toEpochMilli(), "end" to r.endTime.toEpochMilli(), "exerciseType" to r.exerciseType, "title" to r.title, "origin" to origin)
      else -> null
    }
  }

  private fun offset(instant: Instant) = ZoneId.systemDefault().rules.getOffset(instant)

  /** Health Connect wants an end after the start; a meal has one moment, so give it a second. */
  private fun endAfter(start: Long, end: Long) = if (end > start) end else start + 1000

  private fun toRecord(m: Map<String, Any?>): Record {
    val kind = m["kind"] as String
    val id = m["clientRecordId"] as String
    val version = (m["version"] as Number).toLong()
    val metadata = Metadata.manualEntry(clientRecordId = id, clientRecordVersion = version)
    fun ms(key: String) = Instant.ofEpochMilli((m[key] as Number).toLong())
    return when (kind) {
      "weight" -> {
        val t = ms("time")
        WeightRecord(time = t, zoneOffset = offset(t), weight = Mass.kilograms((m["kg"] as Number).toDouble()), metadata = metadata)
      }
      "exercise" -> {
        val s = ms("start")
        val e = Instant.ofEpochMilli(endAfter(s.toEpochMilli(), (m["end"] as Number).toLong()))
        ExerciseSessionRecord(
          startTime = s, startZoneOffset = offset(s), endTime = e, endZoneOffset = offset(e), metadata = metadata,
          exerciseType = ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING, title = m["title"] as String?,
        )
      }
      "nutrition" -> {
        val s = ms("start")
        val e = Instant.ofEpochMilli(endAfter(s.toEpochMilli(), (m["end"] as Number).toLong()))
        NutritionRecord(
          startTime = s, startZoneOffset = offset(s), endTime = e, endZoneOffset = offset(e), metadata = metadata,
          name = m["name"] as String?,
          energy = Energy.kilocalories((m["kcal"] as Number).toDouble()),
          protein = Mass.grams((m["protein"] as Number).toDouble()),
          totalCarbohydrate = Mass.grams((m["carbs"] as Number).toDouble()),
          totalFat = Mass.grams((m["fat"] as Number).toDouble()),
        )
      }
      else -> throw IllegalArgumentException("unknown record kind $kind")
    }
  }

  override fun definition() = ModuleDefinition {
    Name("HealthConnect")

    Function("ownPackage") { context.packageName }

    AsyncFunction("status") {
      when (HealthConnectClient.getSdkStatus(context)) {
        HealthConnectClient.SDK_AVAILABLE -> "available"
        HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "update-required"
        else -> "unavailable"
      }
    }

    AsyncFunction("granted") Coroutine { ->
      val have = client().permissionController.getGrantedPermissions()
      permissionNames.filterValues { it in have }.keys.toList()
    }

    lateinit var permissionLauncher: AppContextActivityResultLauncher<HashSet<String>, Set<String>>

    RegisterActivityContracts {
      permissionLauncher = registerForActivityResult(HealthPermissionContract())
    }

    // Asks for the permissions in one system screen and returns the ones now granted.
    AsyncFunction("requestPermissions") Coroutine { wanted: List<String> ->
      val names = wanted.mapNotNull { permissionNames[it] }.toHashSet()
      val granted = permissionLauncher.launch(names)
      permissionNames.filterValues { it in granted }.keys.toList()
    }

    AsyncFunction("getChangesToken") Coroutine { type: String ->
      client().getChangesToken(ChangesTokenRequest(recordTypes = setOf(recordClass(type))))
    }

    AsyncFunction("getChanges") Coroutine { type: String, token: String ->
      val upserts = mutableListOf<Map<String, Any?>>()
      val deleted = mutableListOf<String>()
      var next = token
      var expired = false
      while (true) {
        val page = client().getChanges(next)
        if (page.changesTokenExpired) {
          expired = true
          break
        }
        for (c in page.changes) {
          when (c) {
            is UpsertionChange -> toJs(c.record)?.let { upserts.add(it) }
            is DeletionChange -> deleted.add(c.recordId)
          }
        }
        next = page.nextChangesToken
        if (!page.hasMore) break
      }
      mapOf("upserts" to upserts, "deletedIds" to deleted, "nextToken" to next, "expired" to expired)
    }

    // Everything of one type since a moment, a page at a time.
    AsyncFunction("readSince") Coroutine { type: String, sinceMs: Double ->
      val out = mutableListOf<Map<String, Any?>>()
      var pageToken: String? = null
      do {
        val res = client().readRecords(
          ReadRecordsRequest(
            recordType = recordClass(type),
            timeRangeFilter = TimeRangeFilter.between(Instant.ofEpochMilli(sinceMs.toLong()), Instant.now()),
            pageSize = 1000,
            pageToken = pageToken,
          ),
        )
        res.records.forEach { r -> toJs(r)?.let { out.add(it) } }
        pageToken = res.pageToken
      } while (pageToken != null)
      out
    }

    // Steps per local calendar day, counted by Health Connect across apps without double counting.
    AsyncFunction("aggregateSteps") Coroutine { dates: List<String> ->
      val totals = mutableMapOf<String, Long>()
      for (d in dates) {
        val day = LocalDate.parse(d)
        val res = client().aggregate(
          AggregateRequest(
            metrics = setOf(StepsRecord.COUNT_TOTAL),
            timeRangeFilter = TimeRangeFilter.between(day.atStartOfDay(), day.plusDays(1).atStartOfDay()),
          ),
        )
        totals[d] = res[StepsRecord.COUNT_TOTAL] ?: 0L
      }
      totals
    }

    // Writes records with our id and version, so writing the same thing again replaces it. Returns our id -> Health Connect id.
    AsyncFunction("write") Coroutine { items: List<Map<String, Any?>> ->
      val records = items.map { toRecord(it) }
      val ids = client().insertRecords(records).recordIdsList
      items.indices.associate { (items[it]["clientRecordId"] as String) to ids[it] }
    }

    AsyncFunction("deleteByClientIds") Coroutine { type: String, ids: List<String> ->
      client().deleteRecords(recordType = recordClass(type), recordIdsList = emptyList(), clientRecordIdsList = ids)
    }
  }
}

/** The Health Connect permission screen, wrapped so Expo's activity-result manager can launch it. */
class HealthPermissionContract : AppContextActivityResultContract<HashSet<String>, Set<String>> {
  private val inner: ActivityResultContract<Set<String>, Set<String>> = PermissionController.createRequestPermissionResultContract()

  override fun createIntent(context: Context, input: HashSet<String>): Intent = inner.createIntent(context, input)

  override fun parseResult(input: HashSet<String>, resultCode: Int, intent: Intent?): Set<String> = inner.parseResult(resultCode, intent)
}
