import SwiftUI
import WidgetKit

struct WeekDots: View {
    let days: [WidgetWeekDay]
    let palette: OpsPalette

    var body: some View {
        HStack(spacing: 4) {
            ForEach(Array(days.prefix(7).enumerated()), id: \.offset) { index, day in
                VStack(spacing: 4) {
                    Circle()
                        .fill(dotColor(day))
                        .frame(width: 8, height: 8)
                        .overlay(
                            Circle()
                                .strokeBorder(palette.accent, lineWidth: day.isToday ? 1.5 : 0)
                                .padding(-2.5)
                        )
                    Text(WeekFormat.letter(index))
                        .font(.system(size: 9, weight: day.isToday ? .bold : .semibold, design: .rounded))
                        .foregroundStyle(day.isToday ? palette.ink : palette.dim)
                }
                .frame(maxWidth: .infinity)
            }
        }
    }

    private func dotColor(_ day: WidgetWeekDay) -> Color {
        if day.landedWork > 0 { return palette.accentSoft }
        if day.isFuture { return palette.fill }
        return palette.track
    }
}

struct WeekBars: View {
    let days: [WidgetWeekDay]
    let palette: OpsPalette

    private var maxWork: Int {
        max(1, days.prefix(7).map(\.landedWork).max() ?? 1)
    }

    var body: some View {
        HStack(alignment: .bottom, spacing: 5) {
            ForEach(Array(days.prefix(7).enumerated()), id: \.offset) { index, day in
                VStack(spacing: 4) {
                    ZStack(alignment: .bottom) {
                        Capsule()
                            .fill(palette.fill)
                            .frame(width: 10, height: 36)
                        if !day.isFuture {
                            Capsule()
                                .fill(barColor(day))
                                .frame(width: 10, height: barHeight(day))
                        }
                    }
                    .frame(height: 36, alignment: .bottom)
                    Text(WeekFormat.letter(index))
                        .font(.system(size: 9, weight: day.isToday ? .bold : .semibold, design: .rounded))
                        .foregroundStyle(day.isToday ? palette.ink : palette.dim)
                }
                .frame(maxWidth: .infinity)
            }
        }
    }

    private func barColor(_ day: WidgetWeekDay) -> Color {
        if day.landedWork > 0 { return day.isToday ? palette.accent : palette.accentSoft.opacity(0.75) }
        return palette.track
    }

    private func barHeight(_ day: WidgetWeekDay) -> CGFloat {
        guard day.landedWork > 0 else { return 3 }
        let scaled = 36 * CGFloat(day.landedWork) / CGFloat(maxWork)
        return max(5, min(36, scaled))
    }
}

struct GoalBar: View {
    let ratio: Double
    let palette: OpsPalette

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule()
                    .fill(palette.track)
                Capsule()
                    .fill(palette.accentSoft)
                    .frame(width: max(0, geo.size.width * min(1, max(0, ratio))))
            }
        }
        .frame(height: 7)
    }
}

struct StreakPill: View {
    let today: WidgetToday
    let palette: OpsPalette

    var body: some View {
        CairnPill(
            text: today.streak == 1 ? "1 day streak" : "\(today.streak) day streak",
            icon: "flame.fill",
            style: today.atRisk ? .tint : .muted,
            palette: palette
        )
    }
}

struct CheckInButton: View {
    let palette: OpsPalette
    var width: CGFloat? = nil

    var body: some View {
        Button(intent: CheckInIntent()) {
            HStack(spacing: 5) {
                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: 13, weight: .bold))
                Text("Check in")
                    .font(.system(size: 13, weight: .bold, design: .rounded))
            }
            .foregroundStyle(palette.onAccent)
            .padding(.horizontal, 12)
            .frame(maxWidth: width == nil ? .infinity : nil)
            .frame(width: width, height: 38)
            .background(
                RoundedRectangle(cornerRadius: 11, style: .continuous)
                    .fill(palette.accent)
            )
        }
        .buttonStyle(.plain)
    }
}

struct CheckedInPill: View {
    let palette: OpsPalette

    var body: some View {
        HStack(spacing: 5) {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 12, weight: .bold))
            Text("Checked in")
                .font(.system(size: 12, weight: .semibold, design: .rounded))
        }
        .foregroundStyle(palette.accentInk)
        .padding(.horizontal, 10)
        .frame(maxWidth: .infinity)
        .frame(height: 38)
        .background(
            RoundedRectangle(cornerRadius: 11, style: .continuous)
                .fill(palette.accentTint)
        )
    }
}

struct CairnTodayFace: View {
    let entry: CairnEntry
    var familyOverride: WidgetFamily? = nil
    @Environment(\.widgetFamily) private var envFamily
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let family = familyOverride ?? envFamily
        let palette = OpsPalette(colorScheme)
        switch entry.state {
        case .data(let today):
            if family == .systemMedium {
                TodayMedium(today: today, palette: palette)
            } else {
                TodaySmall(today: today, palette: palette)
            }
        case .signIn:
            CairnColdFace(kind: .signIn, palette: palette)
        case .unreachable:
            CairnColdFace(kind: .unreachable, palette: palette)
        }
    }
}

private struct TodaySmall: View {
    let today: WidgetToday
    let palette: OpsPalette

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CairnHeader(palette: palette)
            Spacer(minLength: 4)
            Text("\(today.landedWork)")
                .font(.system(size: 58, weight: .heavy, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(palette.accentSoft)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            Text(today.landedWork == 1 ? "PR merged today" : "PRs merged today")
                .font(.system(size: 12, weight: .semibold, design: .rounded))
                .foregroundStyle(palette.muted)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Spacer(minLength: 8)
            StreakPill(today: today, palette: palette)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

private struct TodayMedium: View {
    let today: WidgetToday
    let palette: OpsPalette

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CairnHeader(palette: palette)
            Spacer(minLength: 8)
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(today.landedWork)")
                        .font(.system(size: 50, weight: .heavy, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(palette.accentSoft)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                    Text(today.landedWork == 1 ? "PR merged today" : "PRs merged today")
                        .font(.system(size: 12, weight: .semibold, design: .rounded))
                        .foregroundStyle(palette.muted)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                    Text("\(today.landedLines.formatted()) lines landed")
                        .font(.system(size: 10, weight: .medium, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(palette.faint)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
                Spacer(minLength: 0)
                VStack(alignment: .leading, spacing: 8) {
                    StreakPill(today: today, palette: palette)
                    if today.isCheckedIn {
                        CheckedInPill(palette: palette)
                    } else {
                        CheckInButton(palette: palette)
                    }
                }
                .frame(width: 146, alignment: .leading)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct CairnStreakFace: View {
    let entry: CairnEntry
    var familyOverride: WidgetFamily? = nil
    @Environment(\.widgetFamily) private var envFamily
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let family = familyOverride ?? envFamily
        let palette = OpsPalette(colorScheme)
        switch entry.state {
        case .data(let today):
            if family == .systemMedium {
                StreakMedium(today: today, palette: palette)
            } else {
                StreakSmall(today: today, palette: palette)
            }
        case .signIn:
            CairnColdFace(kind: .signIn, palette: palette)
        case .unreachable:
            CairnColdFace(kind: .unreachable, palette: palette)
        }
    }
}

private struct StreakStatePill: View {
    let today: WidgetToday
    let palette: OpsPalette

    var body: some View {
        CairnPill(
            text: today.atRisk ? "At risk" : "Landed today",
            icon: today.atRisk ? "exclamationmark.circle.fill" : "checkmark.circle.fill",
            style: today.atRisk ? .tint : .solid,
            palette: palette
        )
    }
}

private struct StreakNumber: View {
    let today: WidgetToday
    let palette: OpsPalette
    let size: CGFloat

    var body: some View {
        let color = today.atRisk ? palette.accentInk : palette.accentSoft
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text("\(today.streak)")
                .font(.system(size: size, weight: .heavy, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(color)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            Image(systemName: today.atRisk ? "flame" : "flame.fill")
                .font(.system(size: size * 0.34, weight: .bold))
                .foregroundStyle(today.atRisk ? palette.accentInk : palette.accent)
        }
    }
}

private struct StreakSmall: View {
    let today: WidgetToday
    let palette: OpsPalette

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CairnHeader(palette: palette)
            Spacer(minLength: 4)
            if today.streak > 0 {
                StreakNumber(today: today, palette: palette, size: 52)
                Text("day streak")
                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                    .foregroundStyle(palette.muted)
                Spacer(minLength: 6)
                StreakStatePill(today: today, palette: palette)
            } else {
                Text("No streak yet")
                    .font(.system(size: 24, weight: .bold, design: .rounded))
                    .foregroundStyle(palette.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                Text("Land a PR to start one.")
                    .font(.system(size: 11, weight: .medium, design: .rounded))
                    .foregroundStyle(palette.muted)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 4)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

private struct StreakMedium: View {
    let today: WidgetToday
    let palette: OpsPalette

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CairnHeader(palette: palette)
            Spacer(minLength: 8)
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 5) {
                    if today.streak > 0 {
                        StreakNumber(today: today, palette: palette, size: 50)
                        StreakStatePill(today: today, palette: palette)
                    } else {
                        Text("No streak yet")
                            .font(.system(size: 26, weight: .bold, design: .rounded))
                            .foregroundStyle(palette.ink)
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                        Text("Land a PR to start one.")
                            .font(.system(size: 12, weight: .medium, design: .rounded))
                            .foregroundStyle(palette.muted)
                            .lineLimit(2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer(minLength: 0)
                VStack(alignment: .leading, spacing: 6) {
                    Text("THIS WEEK")
                        .font(.system(size: 9, weight: .bold, design: .rounded))
                        .tracking(1.2)
                        .foregroundStyle(palette.faint)
                    WeekDots(days: today.weekDays, palette: palette)
                    Text("\(today.weekDaysLanded) of 7 days landed")
                        .font(.system(size: 10, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(palette.muted)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
                .padding(10)
                .frame(width: 152, alignment: .leading)
                .background(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .fill(palette.surface)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .strokeBorder(palette.line, lineWidth: 1)
                )
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct CairnWeekGoalFace: View {
    let entry: CairnEntry
    var familyOverride: WidgetFamily? = nil
    @Environment(\.widgetFamily) private var envFamily
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let family = familyOverride ?? envFamily
        let palette = OpsPalette(colorScheme)
        switch entry.state {
        case .data(let today):
            if family == .systemMedium {
                WeekGoalMedium(today: today, palette: palette)
            } else {
                WeekGoalSmall(today: today, palette: palette)
            }
        case .signIn:
            CairnColdFace(kind: .signIn, palette: palette)
        case .unreachable:
            CairnColdFace(kind: .unreachable, palette: palette)
        }
    }
}

private struct GoalMetrics {
    let target: Int
    let landed: Int
    let ratio: Double
    let percent: Int
    let remaining: Int
    let met: Bool

    init(_ goal: WidgetGoal?) {
        target = max(0, goal?.target ?? 0)
        landed = max(0, goal?.landedWork ?? 0)
        if target > 0 {
            let raw = Double(landed) / Double(target)
            ratio = raw
            percent = min(999, Int((raw * 100).rounded()))
            remaining = max(0, target - landed)
            met = landed >= target
        } else {
            ratio = 0
            percent = 0
            remaining = 0
            met = false
        }
    }
}

private struct GoalNoTarget: View {
    let palette: OpsPalette

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("No weekly goal")
                .font(.system(size: 22, weight: .bold, design: .rounded))
                .foregroundStyle(palette.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
            Text("Set weeklyGoalPrs in config.")
                .font(.system(size: 11, weight: .medium, design: .rounded))
                .foregroundStyle(palette.muted)
                .lineLimit(2)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

private struct GoalFooter: View {
    let metrics: GoalMetrics
    let palette: OpsPalette

    var body: some View {
        HStack(spacing: 6) {
            Text(footerText)
                .font(.system(size: 10, weight: .semibold, design: .rounded))
                .foregroundStyle(palette.muted)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Spacer(minLength: 0)
            Text("\(metrics.percent)%")
                .font(.system(size: 10, weight: .bold, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(palette.accentInk)
        }
    }

    private var footerText: String {
        if metrics.met {
            let extra = metrics.landed - metrics.target
            return extra > 0 ? "Goal met · +\(extra)" : "Goal met"
        }
        return "\(metrics.remaining) to go"
    }
}

private struct WeekGoalSmall: View {
    let today: WidgetToday
    let palette: OpsPalette

    var body: some View {
        let metrics = GoalMetrics(today.goal)
        VStack(alignment: .leading, spacing: 0) {
            CairnHeader(palette: palette)
            Spacer(minLength: 4)
            if metrics.target > 0 {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text("\(metrics.landed)")
                        .font(.system(size: 48, weight: .heavy, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(palette.accentSoft)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                    Text("/ \(metrics.target)")
                        .font(.system(size: 16, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(palette.muted)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                Text("PRs this week")
                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                    .foregroundStyle(palette.muted)
                    .lineLimit(1)
                Spacer(minLength: 6)
                GoalBar(ratio: metrics.ratio, palette: palette)
                Spacer(minLength: 6)
                GoalFooter(metrics: metrics, palette: palette)
            } else {
                Spacer(minLength: 4)
                GoalNoTarget(palette: palette)
                Spacer(minLength: 6)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

private struct WeekGoalMedium: View {
    let today: WidgetToday
    let palette: OpsPalette

    var body: some View {
        let metrics = GoalMetrics(today.goal)
        VStack(alignment: .leading, spacing: 0) {
            CairnHeader(palette: palette)
            Spacer(minLength: 8)
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    if metrics.target > 0 {
                        HStack(alignment: .firstTextBaseline, spacing: 4) {
                            Text("\(metrics.landed)")
                                .font(.system(size: 42, weight: .heavy, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(palette.accentSoft)
                                .lineLimit(1)
                                .minimumScaleFactor(0.6)
                            Text("/ \(metrics.target)")
                                .font(.system(size: 14, weight: .semibold, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(palette.muted)
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                        }
                        Text("PRs this week")
                            .font(.system(size: 12, weight: .semibold, design: .rounded))
                            .foregroundStyle(palette.muted)
                            .lineLimit(1)
                        Spacer(minLength: 4)
                        GoalBar(ratio: metrics.ratio, palette: palette)
                        Spacer(minLength: 4)
                        GoalFooter(metrics: metrics, palette: palette)
                    } else {
                        GoalNoTarget(palette: palette)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text("THIS WEEK")
                            .font(.system(size: 9, weight: .bold, design: .rounded))
                            .tracking(1.2)
                            .foregroundStyle(palette.faint)
                        Spacer(minLength: 2)
                        Text("\(today.weekLines.formatted()) lines")
                            .font(.system(size: 9, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(palette.dim)
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                    }
                    WeekBars(days: today.weekDays, palette: palette)
                }
                .padding(10)
                .frame(width: 152, alignment: .leading)
                .background(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .fill(palette.surface)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .strokeBorder(palette.line, lineWidth: 1)
                )
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct CairnCheckInFace: View {
    let entry: CairnEntry
    var familyOverride: WidgetFamily? = nil
    @Environment(\.widgetFamily) private var envFamily
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let family = familyOverride ?? envFamily
        let palette = OpsPalette(colorScheme)
        switch entry.state {
        case .data(let today):
            if family == .systemMedium {
                CheckInMedium(today: today, palette: palette)
            } else {
                CheckInSmall(today: today, palette: palette)
            }
        case .signIn:
            CairnColdFace(kind: .signIn, palette: palette)
        case .unreachable:
            CairnColdFace(kind: .unreachable, palette: palette)
        }
    }
}

private func checkedInDetail(_ today: WidgetToday) -> String {
    if let time = DayFormat.time(today.checkedInAt) {
        return "Today at \(time)"
    }
    return DayFormat.short(today.day)
}

private struct CheckMark: View {
    let palette: OpsPalette
    let size: CGFloat

    var body: some View {
        ZStack {
            Circle()
                .fill(palette.accentTint)
                .frame(width: size, height: size)
            Image(systemName: "checkmark")
                .font(.system(size: size * 0.46, weight: .bold))
                .foregroundStyle(palette.accentInk)
        }
    }
}

private struct CheckInSmall: View {
    let today: WidgetToday
    let palette: OpsPalette

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CairnHeader(palette: palette)
            Spacer(minLength: 6)
            if today.isCheckedIn {
                CheckMark(palette: palette, size: 36)
                Spacer(minLength: 6)
                Text("Checked in")
                    .font(.system(size: 22, weight: .bold, design: .rounded))
                    .foregroundStyle(palette.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                Text(checkedInDetail(today))
                    .font(.system(size: 11, weight: .medium, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(palette.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            } else {
                Text("Check in")
                    .font(.system(size: 24, weight: .bold, design: .rounded))
                    .foregroundStyle(palette.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                Text(DayFormat.short(today.day))
                    .font(.system(size: 11, weight: .medium, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(palette.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Spacer(minLength: 8)
                CheckInButton(palette: palette)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

private struct CheckInMedium: View {
    let today: WidgetToday
    let palette: OpsPalette

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CairnHeader(palette: palette)
            Spacer(minLength: 8)
            if today.isCheckedIn {
                HStack(alignment: .center, spacing: 10) {
                    CheckMark(palette: palette, size: 38)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Checked in")
                            .font(.system(size: 26, weight: .bold, design: .rounded))
                            .foregroundStyle(palette.ink)
                            .lineLimit(1)
                            .minimumScaleFactor(0.75)
                        Text(checkedInDetail(today))
                            .font(.system(size: 11, weight: .medium, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(palette.muted)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                    }
                    Spacer(minLength: 4)
                    CairnPill(text: "Done", icon: "checkmark.circle.fill", style: .tint, palette: palette)
                }
            } else {
                HStack(alignment: .center, spacing: 12) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Check in")
                            .font(.system(size: 28, weight: .bold, design: .rounded))
                            .foregroundStyle(palette.ink)
                            .lineLimit(1)
                            .minimumScaleFactor(0.75)
                        Text("Today · \(DayFormat.short(today.day))")
                            .font(.system(size: 11, weight: .medium, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(palette.muted)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                    }
                    Spacer(minLength: 4)
                    CheckInButton(palette: palette, width: 124)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}
