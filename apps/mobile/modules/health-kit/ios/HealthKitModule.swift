import ExpoModulesCore
import HealthKit

/// Apple Health for Kaizen. It has the same functions as the Android Health Connect module (see src/health/types.ts), so the sync
/// engine does not know which one it talks to. Differences from Android:
///  - A "changes token" is an archived HKQueryAnchor. It never expires.
///  - Apple does not say whether a READ permission was granted (privacy). `granted` reports a read permission as granted once
///    the question has been asked; if the person said no, reads simply come back empty.
///  - There is no separate background or history permission: read:background and read:history follow the read answers.
public class HealthKitModule: Module {
  private let store = HKHealthStore()
  private let titleKey = "KaizenTitle"
  private let recentDays = 30.0

  // MARK: types

  private var steps: HKQuantityType { HKQuantityType(.stepCount) }
  private var weight: HKQuantityType { HKQuantityType(.bodyMass) }
  private var nutritionTypes: [(HKQuantityType, String)] {
    [(HKQuantityType(.dietaryEnergyConsumed), "kcal"), (HKQuantityType(.dietaryProtein), "protein"), (HKQuantityType(.dietaryCarbohydrates), "carbs"), (HKQuantityType(.dietaryFatTotal), "fat")]
  }

  private func readType(_ name: String) throws -> HKSampleType {
    switch name {
    case "steps": return steps
    case "weight": return weight
    case "exercise": return HKObjectType.workoutType()
    default: throw Exception(name: "BadType", description: "unknown record type \(name)")
    }
  }

  /// What each permission name needs: types to read and types to write.
  private func needs(_ perm: String) -> (read: Set<HKObjectType>, share: Set<HKSampleType>) {
    switch perm {
    case "read:steps": return ([steps], [])
    case "read:weight": return ([weight], [])
    case "read:exercise": return ([HKObjectType.workoutType()], [])
    case "write:weight": return ([], [weight])
    case "write:exercise": return ([], [HKObjectType.workoutType()])
    case "write:nutrition": return ([], Set(nutritionTypes.map { $0.0 as HKSampleType }))
    default: return ([], [])
    }
  }

  private let allPerms = ["read:steps", "read:weight", "read:exercise", "write:weight", "write:exercise", "write:nutrition", "read:background", "read:history"]

  private func grantedList() async throws -> [String] {
    var out: [String] = []
    var anyReadAsked = false
    for p in allPerms {
      let n = needs(p)
      if p.hasPrefix("read:"), !n.read.isEmpty {
        let s = try await store.statusForAuthorizationRequest(toShare: [], read: n.read)
        if s == .unnecessary { out.append(p); anyReadAsked = true }
      } else if p.hasPrefix("write:") {
        if n.share.allSatisfy({ store.authorizationStatus(for: $0) == .sharingAuthorized }) { out.append(p) }
      }
    }
    if anyReadAsked { out.append(contentsOf: ["read:background", "read:history"]) }
    return out
  }

  // MARK: reading

  private func ms(_ d: Date) -> Double { (d.timeIntervalSince1970 * 1000).rounded() }
  private func date(_ ms: Double) -> Date { Date(timeIntervalSince1970: ms / 1000) }
  private func origin(_ s: HKSample) -> String { s.sourceRevision.source.bundleIdentifier }

  /// Health Connect exercise codes, which is what the app's labels use, for the Apple activity types that matter.
  private func exerciseCode(_ t: HKWorkoutActivityType) -> Int {
    switch t {
    case .walking: return 79
    case .running: return 56
    case .cycling: return 8
    case .hiking: return 37
    case .swimming: return 74
    case .yoga: return 83
    case .pilates: return 48
    case .rowing: return 54
    case .elliptical: return 25
    case .dance, .socialDance, .cardioDance: return 16
    case .traditionalStrengthTraining, .functionalStrengthTraining: return 70
    default: return 0
    }
  }

  private func toJs(_ s: HKSample) -> [String: Any]? {
    if let q = s as? HKQuantitySample {
      if q.quantityType == steps {
        return ["kind": "steps", "id": s.uuid.uuidString, "start": ms(s.startDate), "end": ms(s.endDate), "count": Int(q.quantity.doubleValue(for: .count()).rounded()), "origin": origin(s)]
      }
      if q.quantityType == weight {
        return ["kind": "weight", "id": s.uuid.uuidString, "time": ms(s.startDate), "kg": q.quantity.doubleValue(for: .gramUnit(with: .kilo)), "origin": origin(s)]
      }
    }
    if let w = s as? HKWorkout {
      var out: [String: Any] = ["kind": "exercise", "id": s.uuid.uuidString, "start": ms(s.startDate), "end": ms(s.endDate), "exerciseType": exerciseCode(w.workoutActivityType), "origin": origin(s)]
      out["title"] = (w.metadata?[titleKey] as? String) ?? NSNull()
      return out
    }
    return nil
  }

  private func anchorText(_ a: HKQueryAnchor?) -> String {
    guard let a, let d = try? NSKeyedArchiver.archivedData(withRootObject: a, requiringSecureCoding: true) else { return "" }
    return d.base64EncodedString()
  }

  private func anchor(_ text: String) -> HKQueryAnchor? {
    guard let d = Data(base64Encoded: text) else { return nil }
    return try? NSKeyedUnarchiver.unarchivedObject(ofClass: HKQueryAnchor.self, from: d)
  }

  private func anchored(_ type: HKSampleType, from anchor: HKQueryAnchor?, predicate: NSPredicate?) async throws -> ([HKSample], [HKDeletedObject], HKQueryAnchor?) {
    try await withCheckedThrowingContinuation { cont in
      let q = HKAnchoredObjectQuery(type: type, predicate: predicate, anchor: anchor, limit: HKObjectQueryNoLimit) { _, samples, deleted, newAnchor, error in
        if let error { cont.resume(throwing: error) } else { cont.resume(returning: (samples ?? [], deleted ?? [], newAnchor)) }
      }
      store.execute(q)
    }
  }

  private func since(_ d: Date) -> NSPredicate { HKQuery.predicateForSamples(withStart: d, end: nil, options: .strictStartDate) }

  // MARK: writing

  private func endAfter(_ start: Double, _ end: Double) -> Double { end > start ? end : start + 1000 }

  private func syncMeta(_ id: String, _ version: Double) -> [String: Any] {
    [HKMetadataKeySyncIdentifier: id, HKMetadataKeySyncVersion: NSNumber(value: Int(version))]
  }

  /// Saves one item and returns the Apple Health id of what was written.
  private func write(_ m: [String: Any]) async throws -> String {
    guard let kind = m["kind"] as? String, let id = m["clientRecordId"] as? String, let version = (m["version"] as? NSNumber)?.doubleValue else {
      throw Exception(name: "BadItem", description: "a record to write needs kind, clientRecordId and version")
    }
    func num(_ key: String) -> Double { (m[key] as? NSNumber)?.doubleValue ?? 0 }
    var meta = syncMeta(id, version)
    meta[HKMetadataKeyWasUserEntered] = true
    switch kind {
    case "weight":
      let t = date(num("time"))
      let s = HKQuantitySample(type: weight, quantity: HKQuantity(unit: .gramUnit(with: .kilo), doubleValue: num("kg")), start: t, end: t, metadata: meta)
      try await store.save(s)
      return s.uuid.uuidString
    case "exercise":
      let start = date(num("start")), end = date(endAfter(num("start"), num("end")))
      if let title = m["title"] as? String { meta[titleKey] = title }
      let config = HKWorkoutConfiguration()
      config.activityType = .traditionalStrengthTraining
      let b = HKWorkoutBuilder(healthStore: store, configuration: config, device: .local())
      try await b.beginCollection(at: start)
      try await b.addMetadata(meta)
      try await b.endCollection(at: end)
      guard let w = try await b.finishWorkout() else { throw Exception(name: "NoWorkout", description: "Apple Health did not save the workout") }
      return w.uuid.uuidString
    case "nutrition":
      let start = date(num("start")), end = date(endAfter(num("start"), num("end")))
      let values: [String: (HKUnit, Double)] = ["kcal": (.kilocalorie(), num("kcal")), "protein": (.gram(), num("protein")), "carbs": (.gram(), num("carbs")), "fat": (.gram(), num("fat"))]
      // each part has its own sync identifier, so writing a meal again replaces its parts instead of adding new ones
      var parts = Set<HKSample>()
      for (type, key) in nutritionTypes {
        let (unit, value) = values[key]!
        var pm = syncMeta("\(id):\(key)", version)
        pm[HKMetadataKeyWasUserEntered] = true
        parts.insert(HKQuantitySample(type: type, quantity: HKQuantity(unit: unit, doubleValue: value), start: start, end: end, metadata: pm))
      }
      if let name = m["name"] as? String { meta[HKMetadataKeyFoodType] = name }
      let c = HKCorrelation(type: HKCorrelationType(.food), start: start, end: end, objects: parts, metadata: meta)
      try await store.save(c)
      return c.uuid.uuidString
    default:
      throw Exception(name: "BadItem", description: "unknown record kind \(kind)")
    }
  }

  // MARK: the module

  public func definition() -> ModuleDefinition {
    Name("HealthKit")

    Function("ownPackage") { Bundle.main.bundleIdentifier ?? "" }

    AsyncFunction("status") { () -> String in HKHealthStore.isHealthDataAvailable() ? "available" : "unavailable" }

    AsyncFunction("granted") { () async throws -> [String] in try await self.grantedList() }

    AsyncFunction("requestPermissions") { (wanted: [String]) async throws -> [String] in
      var read = Set<HKObjectType>(), share = Set<HKSampleType>()
      for p in wanted { let n = self.needs(p); read.formUnion(n.read); share.formUnion(n.share) }
      if !read.isEmpty || !share.isEmpty { try await self.store.requestAuthorization(toShare: share, read: read) }
      return try await self.grantedList()
    }

    // The token for "from now on". The recent past is read separately, so the anchor is taken over the same recent window.
    AsyncFunction("getChangesToken") { (type: String) async throws -> String in
      let (_, _, a) = try await self.anchored(try self.readType(type), from: nil, predicate: self.since(Date().addingTimeInterval(-self.recentDays * 86_400)))
      return self.anchorText(a)
    }

    AsyncFunction("getChanges") { (type: String, token: String) async throws -> [String: Any] in
      guard let a = self.anchor(token) else { return ["upserts": [[String: Any]](), "deletedIds": [String](), "nextToken": token, "expired": true] }
      let (samples, deleted, next) = try await self.anchored(try self.readType(type), from: a, predicate: nil)
      return ["upserts": samples.compactMap { self.toJs($0) }, "deletedIds": deleted.map { $0.uuid.uuidString }, "nextToken": self.anchorText(next), "expired": false]
    }

    AsyncFunction("readSince") { (type: String, sinceMs: Double) async throws -> [[String: Any]] in
      let t = try self.readType(type)
      let samples: [HKSample] = try await withCheckedThrowingContinuation { cont in
        let q = HKSampleQuery(sampleType: t, predicate: self.since(self.date(sinceMs)), limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, s, error in
          if let error { cont.resume(throwing: error) } else { cont.resume(returning: s ?? []) }
        }
        self.store.execute(q)
      }
      return samples.compactMap { self.toJs($0) }
    }

    // Steps per local day. HealthKit's statistics already count each moment once when several sources overlap.
    AsyncFunction("aggregateSteps") { (dates: [String]) async throws -> [String: Int] in
      let f = DateFormatter()
      f.calendar = Calendar.current
      f.timeZone = Calendar.current.timeZone
      f.dateFormat = "yyyy-MM-dd"
      var totals: [String: Int] = [:]
      for d in dates {
        guard let day = f.date(from: d), let next = Calendar.current.date(byAdding: .day, value: 1, to: day) else { continue }
        let sum: Double = try await withCheckedThrowingContinuation { cont in
          let q = HKStatisticsQuery(quantityType: self.steps, quantitySamplePredicate: HKQuery.predicateForSamples(withStart: day, end: next, options: .strictStartDate), options: .cumulativeSum) { _, stats, error in
            // "no data found" is how HealthKit says zero
            if let e = error as? HKError, e.code == .errorNoData { cont.resume(returning: 0) }
            else if let error { cont.resume(throwing: error) }
            else { cont.resume(returning: stats?.sumQuantity()?.doubleValue(for: .count()) ?? 0) }
          }
          self.store.execute(q)
        }
        totals[d] = Int(sum.rounded())
      }
      return totals
    }

    AsyncFunction("write") { (items: [[String: Any]]) async throws -> [String: String] in
      var ids: [String: String] = [:]
      for m in items { ids[m["clientRecordId"] as? String ?? ""] = try await self.write(m) }
      return ids
    }

    AsyncFunction("deleteByClientIds") { (type: String, ids: [String]) async throws in
      func remove(_ t: HKObjectType, _ ids: [String]) async throws {
        let p = HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier, allowedValues: ids)
        _ = try await self.store.deleteObjects(of: t, predicate: p)
      }
      switch type {
      case "weight": try await remove(self.weight, ids)
      case "exercise": try await remove(HKObjectType.workoutType(), ids)
      case "nutrition":
        try await remove(HKCorrelationType(.food), ids)
        for (t, key) in self.nutritionTypes { try await remove(t, ids.map { "\($0):\(key)" }) }
      default: throw Exception(name: "BadType", description: "unknown record type \(type)")
      }
    }
  }
}
