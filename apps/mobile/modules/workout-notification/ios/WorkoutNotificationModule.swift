import ActivityKit
import ExpoModulesCore

/// The running workout as a Live Activity (Lock Screen and Dynamic Island): the iPhone side of the Android ongoing notification,
/// with the same functions. TypeScript decides what it says; iOS draws the clock, so it keeps ticking with the app asleep.
public class WorkoutNotificationModule: Module {
  /// Updates run one after another, so a quick "resting" then "set 3" can never land in the wrong order.
  private var last: Task<Void, Never>?
  private func enqueue(_ work: @escaping @Sendable () async -> Void) {
    let previous = last
    last = Task {
      await previous?.value
      await work()
    }
  }

  public func definition() -> ModuleDefinition {
    Name("WorkoutNotification")

    Function("canPost") { ActivityAuthorizationInfo().areActivitiesEnabled }

    // iOS asks by itself, under the first Live Activity on the Lock Screen.
    Function("requestPermission") {}

    // atMs < 0 means no clock.
    Function("show") { (title: String, text: String, atMs: Double, countDown: Bool) -> Bool in
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
      let at = atMs >= 0 ? Date(timeIntervalSince1970: atMs / 1000) : nil
      self.enqueue {
        let running = Activity<WorkoutActivityAttributes>.activities.first { $0.activityState == .active || $0.activityState == .stale }
        var state = WorkoutActivityAttributes.ContentState(title: title, text: text, at: at, countDown: countDown, from: nil)
        if countDown, let at {
          // The same rest posted again (or made 15 s longer) keeps the start it had, so the bar does not jump back to full.
          let was = running?.content.state
          state.from = was?.countDown == true && (was?.at ?? .distantPast) > Date() ? was?.from : Date()
          if let from = state.from, from >= at { state.from = nil }
        }
        // When the rest runs out the app is asleep and cannot update this; going stale is what turns it into "Rest is over".
        let content = ActivityContent(state: state, staleDate: countDown ? at : nil)
        if let running {
          await running.update(content)
        } else {
          _ = try? Activity.request(attributes: WorkoutActivityAttributes(), content: content)
        }
      }
      return true
    }

    // Ends every one, including any left from before the app was last closed.
    Function("hide") {
      self.enqueue {
        for a in Activity<WorkoutActivityAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
      }
    }
  }
}
