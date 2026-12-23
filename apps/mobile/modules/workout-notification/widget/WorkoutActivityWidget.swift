import ActivityKit
import SwiftUI
import WidgetKit

// Colours from design/README.md.
private let pink = Color(red: 1, green: 0x5C / 255, blue: 0x8A / 255)
private let ink = Color(red: 0xF5 / 255, green: 0xF5 / 255, blue: 0xF7 / 255)
private let muted = Color(red: 0xAE / 255, green: 0xAE / 255, blue: 0xB2 / 255)

private typealias Info = WorkoutActivityAttributes.ContentState

private extension Info {
  func heading(_ over: Bool) -> String { countDown && over ? "Rest is over" : title }
}

/// The clock: down to the end of a rest, or up from the start of the workout. iOS ticks it.
private struct Clock: View {
  let info: Info
  let over: Bool
  var body: some View {
    if let at = info.at {
      if info.countDown {
        if over { Text("0:00") } else { Text(timerInterval: min(Date(), at)...at, countsDown: true) }
      } else {
        Text(at, style: .timer)
      }
    }
  }
}

private struct Glyph: View {
  let resting: Bool
  var body: some View {
    Image(systemName: resting ? "timer" : "dumbbell.fill").foregroundStyle(pink)
  }
}

private struct RestBar: View {
  let info: Info
  let over: Bool
  var body: some View {
    if info.countDown, !over, let from = info.from, let at = info.at, from < at {
      ProgressView(timerInterval: from...at, countsDown: true, label: { EmptyView() }, currentValueLabel: { EmptyView() }).tint(pink)
    }
  }
}

private struct LockScreen: View {
  let info: Info
  let over: Bool
  var body: some View {
    VStack(spacing: 10) {
      HStack(spacing: 14) {
        Glyph(resting: info.countDown).font(.title2).accessibilityHidden(true)
        VStack(alignment: .leading, spacing: 3) {
          Text(info.heading(over)).font(.headline).foregroundStyle(ink).lineLimit(2).minimumScaleFactor(0.85)
          Text(info.text).font(.subheadline).foregroundStyle(muted).lineLimit(1)
        }
        Spacer(minLength: 8)
        Clock(info: info, over: over)
          .font(.system(size: 32, weight: .bold, design: .rounded)).monospacedDigit()
          .foregroundStyle(info.countDown ? pink : ink)
          .multilineTextAlignment(.trailing).lineLimit(1).minimumScaleFactor(0.6)
          .frame(maxWidth: 104, alignment: .trailing)
      }
      RestBar(info: info, over: over)
    }
    .padding(16)
  }
}

struct WorkoutActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
      LockScreen(info: context.state, over: context.isStale)
        .activityBackgroundTint(.black)
        .activitySystemActionForegroundColor(ink)
    } dynamicIsland: { context in
      let info = context.state
      let over = context.isStale
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) { Glyph(resting: info.countDown).font(.title2).padding(.leading, 4) }
        DynamicIslandExpandedRegion(.trailing) {
          Clock(info: info, over: over).font(.title2.bold()).monospacedDigit().foregroundStyle(pink)
            .multilineTextAlignment(.trailing).frame(maxWidth: 90, alignment: .trailing)
        }
        DynamicIslandExpandedRegion(.center) { Text(info.heading(over)).font(.headline).lineLimit(1) }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(spacing: 8) {
            Text(info.text).font(.subheadline).foregroundStyle(muted).lineLimit(1)
            RestBar(info: info, over: over)
          }
        }
      } compactLeading: {
        Glyph(resting: info.countDown)
      } compactTrailing: {
        // A timer text takes all the width it can get, so it needs a limit here.
        Clock(info: info, over: over).monospacedDigit().foregroundStyle(pink).multilineTextAlignment(.trailing).frame(maxWidth: 52)
      } minimal: {
        Glyph(resting: info.countDown)
      }
      .keylineTint(pink)
    }
  }
}

@main
struct KaizenWidgets: WidgetBundle {
  var body: some Widget { WorkoutActivityWidget() }
}
