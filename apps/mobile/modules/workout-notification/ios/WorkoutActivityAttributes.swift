import ActivityKit
import Foundation

/// What the Lock Screen shows about the running workout. Compiled into both the app and the widget extension
/// (plugins/withWorkoutActivity.js adds this same file to the extension): iOS matches the two by the type's name and shape.
struct WorkoutActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var title: String
    var text: String
    /// The moment the clock counts from, or down to. Nil when there is no clock.
    var at: Date?
    var countDown: Bool
    /// When a countdown began, so its bar can show how much is left.
    var from: Date?
  }
}
