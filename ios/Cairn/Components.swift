import SwiftUI

struct OpsPressStyle: ButtonStyle {
    var scale: CGFloat = 0.96

    func makeBody(configuration: Configuration) -> some View {
        OpsPressBody(configuration: configuration, scale: scale)
    }
}

private struct OpsPressBody: View {
    let configuration: ButtonStyleConfiguration
    let scale: CGFloat
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        configuration.label
            .scaleEffect(configuration.isPressed && !reduceMotion ? scale : 1)
            .opacity(configuration.isPressed ? 0.92 : 1)
            .animation(.snappy(duration: 0.22, extraBounce: 0.06), value: configuration.isPressed)
    }
}

extension ButtonStyle where Self == OpsPressStyle {
    static var opsPress: OpsPressStyle { OpsPressStyle() }
    static func opsPress(scale: CGFloat) -> OpsPressStyle { OpsPressStyle(scale: scale) }
}

struct HeatmapGrid: View {
    let weeks: [WeekSummary]
    let days: [DaySummary]
    let today: String
    var selected: String? = nil
    var interactive: Bool = false
    var onSelect: ((String) -> Void)? = nil
    var showWeekdayLabels: Bool = false
    var cellSize: CGFloat? = nil
    var spacing: CGFloat = 4

    private var dayIndex: [String: DaySummary] {
        Dictionary(uniqueKeysWithValues: days.map { ($0.day, $0) })
    }

    private var weekdayLabels: [String] {
        ["Mon", "", "Wed", "", "Fri", "", ""]
    }

    private var unit: CGFloat { cellSize ?? 20 }
    private var step: CGFloat { interactive ? 0 : spacing }

    private var usesHorizontalScroll: Bool {
        interactive && showWeekdayLabels && cellSize != nil
    }

    var body: some View {
        let index = dayIndex
        if usesHorizontalScroll {
            HStack(alignment: .top, spacing: step) {
                weekdayGutter
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(alignment: .top, spacing: step) {
                        weekColumns(index: index)
                    }
                    .scrollTargetLayout()
                }
                .scrollTargetBehavior(.viewAligned)
                .defaultScrollAnchor(.trailing)
            }
        } else {
            HStack(alignment: .top, spacing: step) {
                weekdayGutter
                weekColumns(index: index)
            }
        }
    }

    @ViewBuilder
    private var weekdayGutter: some View {
        if showWeekdayLabels {
            VStack(spacing: step) {
                ForEach(0..<7, id: \.self) { row in
                    Text(weekdayLabels[row])
                        .font(.system(size: 9, weight: .medium, design: .rounded))
                        .foregroundStyle(Ops.faint)
                        .frame(width: 26, height: interactive ? unit + 4 : unit, alignment: .leading)
                }
            }
        }
    }

    @ViewBuilder
    private func weekColumns(index: [String: DaySummary]) -> some View {
        ForEach(weeks) { week in
            VStack(spacing: step) {
                ForEach(0..<7, id: \.self) { row in
                    let day = DayMath.addDays(week.startDay, row)
                    let summary = index[day]
                    let isFuture = day > today || summary == nil
                    let count = summary?.landedWork ?? 0
                    if interactive {
                        Button {
                            if !isFuture { onSelect?(day) }
                        } label: {
                            cell(count: count, isFuture: isFuture, isSelected: selected == day)
                                .frame(width: unit + 4, height: unit + 4)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.opsPress(scale: 0.86))
                        .disabled(isFuture)
                        .accessibilityLabel("\(DayMath.label(day)): \(count) merged")
                    } else {
                        cell(count: count, isFuture: isFuture, isSelected: false)
                    }
                }
            }
            .frame(maxWidth: cellSize == nil ? .infinity : nil)
        }
    }

    @ViewBuilder
    private func cell(count: Int, isFuture: Bool, isSelected: Bool) -> some View {
        let shape = RoundedRectangle(cornerRadius: 5, style: .continuous)
        if cellSize != nil {
            cellShape(shape: shape, count: count, isFuture: isFuture, isSelected: isSelected)
                .frame(width: unit, height: unit)
                .animation(.snappy(duration: 0.22, extraBounce: 0), value: isSelected)
        } else {
            cellShape(shape: shape, count: count, isFuture: isFuture, isSelected: isSelected)
                .aspectRatio(1, contentMode: .fit)
        }
    }

    private func cellShape(shape: RoundedRectangle, count: Int, isFuture: Bool, isSelected: Bool) -> some View {
        shape
            .fill(isFuture ? Color.clear : Ops.heat[DayMath.heatLevel(count)])
            .overlay {
                if isFuture {
                    shape.strokeBorder(Color.white.opacity(0.07), style: StrokeStyle(lineWidth: 1, dash: [2, 2]))
                } else if isSelected {
                    shape.strokeBorder(Ops.bright, lineWidth: 1.5)
                }
            }
    }
}

struct LegendRow: View {
    var body: some View {
        HStack(spacing: 4) {
            Text("Less")
                .font(.system(size: 10, weight: .medium, design: .rounded))
                .foregroundStyle(Ops.faint)
            ForEach(0..<5, id: \.self) { level in
                RoundedRectangle(cornerRadius: 3, style: .continuous)
                    .fill(Ops.heat[level])
                    .frame(width: 10, height: 10)
            }
            Text("More")
                .font(.system(size: 10, weight: .medium, design: .rounded))
                .foregroundStyle(Ops.faint)
        }
    }
}

struct PRRow: View {
    let pr: PrSummary

    var body: some View {
        if let url = URL(string: pr.url) {
            Link(destination: url) {
                content
            }
            .buttonStyle(.opsPress(scale: 0.985))
        } else {
            content
        }
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 8) {
                Text(pr.repoName)
                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                    .foregroundStyle(Ops.orangeWarm)
                Text("#\(String(pr.number))")
                    .font(.system(size: 12, weight: .medium, design: .rounded))
                    .foregroundStyle(Ops.faint)
                Spacer()
                Text("+\(DayMath.formatNumber(pr.landedLines))")
                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(Ops.orangeWarm)
            }
            Text(pr.title)
                .font(.system(size: 14, weight: .medium, design: .rounded))
                .foregroundStyle(Ops.body)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(Color.white.opacity(0.04))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(Color.white.opacity(0.05), lineWidth: 1)
        )
    }
}

struct QuietWeekStrip: View {
    let weekSoFar: WeekSoFar
    private let letters = ["M", "T", "W", "T", "F", "S", "S"]

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("This week so far")
                .font(.system(size: 12, weight: .semibold, design: .rounded))
                .foregroundStyle(Ops.faint)
            HStack(spacing: 6) {
                ForEach(Array(weekSoFar.days.enumerated()), id: \.element.id) { index, item in
                    VStack(spacing: 6) {
                        Text(index < letters.count ? letters[index] : "")
                            .font(.system(size: 11, weight: .semibold, design: .rounded))
                            .foregroundStyle(item.isToday ? Ops.orangeWarm : Ops.faint)
                        Text(item.isFuture ? "–" : "\(item.landedWork)")
                            .font(.system(size: 18, weight: .bold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(item.isFuture ? Ops.dim : (item.isToday ? Ops.orangeLight : Ops.bright))
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 8)
                    .background(
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .fill(item.isToday ? Ops.orange.opacity(0.14) : Color.white.opacity(0.04))
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .stroke(item.isToday ? Ops.orange.opacity(0.35) : Color.clear, lineWidth: 1)
                    )
                }
            }
            Text("\(DayMath.formatNumber(weekSoFar.landedWork)) landed · \(DayMath.formatNumber(weekSoFar.landedLines)) lines")
                .font(.system(size: 13, weight: .medium, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(Ops.muted)
        }
    }
}

struct QuietDayBlock: View {
    var subtitle: String? = nil

    var body: some View {
        VStack(spacing: 6) {
            Text("0")
                .font(.system(size: 64, weight: .heavy, design: .rounded))
                .foregroundStyle(Ops.bright)
                .monospacedDigit()
            Text("Quiet day — nothing landed")
                .font(.system(size: 16, weight: .semibold, design: .rounded))
                .foregroundStyle(Ops.bright)
            if let subtitle {
                Text(subtitle)
                    .font(.system(size: 13, weight: .medium, design: .rounded))
                    .foregroundStyle(Ops.muted)
                    .multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
    }
}

struct ErrorCard: View {
    let message: String
    let baseURL: String
    let onRetry: () -> Void

    private var tokenMissing: Bool { message.contains("GITHUB_TOKEN") }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(tokenMissing ? "Cairn needs a GitHub token" : "Cairn could not load GitHub data")
                .font(.system(size: 20, weight: .bold, design: .rounded))
                .foregroundStyle(Ops.bright)
            Text(message)
                .font(.system(size: 14, weight: .medium, design: .rounded))
                .foregroundStyle(Ops.body)
                .fixedSize(horizontal: false, vertical: true)
            if tokenMissing {
                Text("Start the server with GITHUB_TOKEN=ghp_… bun dev. The token stays on the server and never reaches the app.")
                    .font(.system(size: 13, weight: .medium, design: .rounded))
                    .foregroundStyle(Ops.faint)
            } else {
                Text("Server: \(baseURL)")
                    .font(.system(size: 12, weight: .medium, design: .rounded))
                    .foregroundStyle(Ops.dim)
            }
            Button(action: onRetry) {
                Text("Try again")
                    .font(.system(size: 14, weight: .semibold, design: .rounded))
                    .foregroundStyle(Color(hex: 0x1B100A))
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(Capsule().fill(Ops.orange))
            }
            .buttonStyle(.opsPress)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .opsCard()
    }
}

struct SheetHeader: View {
    let title: String
    var subtitle: String? = nil
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(.system(size: 22, weight: .bold, design: .rounded))
                    .foregroundStyle(Ops.bright)
                if let subtitle {
                    Text(subtitle)
                        .font(.system(size: 13, weight: .medium, design: .rounded))
                        .foregroundStyle(Ops.muted)
                }
            }
            Spacer()
            Button {
                dismiss()
            } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundStyle(Ops.muted)
                    .frame(width: 32, height: 32)
                    .background(Circle().fill(Ops.inset))
            }
            .buttonStyle(.opsPress)
            .accessibilityLabel("Close")
        }
    }
}

struct InlineErrorCard: View {
    let message: String
    let onRetry: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Could not load this yet")
                .font(.system(size: 17, weight: .semibold, design: .rounded))
                .foregroundStyle(Ops.bright)
            Text(message)
                .font(.system(size: 14, weight: .medium, design: .rounded))
                .foregroundStyle(Ops.body)
                .fixedSize(horizontal: false, vertical: true)
            Button(action: onRetry) {
                Text("Try again")
                    .font(.system(size: 14, weight: .semibold, design: .rounded))
                    .foregroundStyle(Color(hex: 0x1B100A))
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(Capsule().fill(Ops.orange))
            }
            .buttonStyle(.opsPress)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .opsCard()
    }
}
