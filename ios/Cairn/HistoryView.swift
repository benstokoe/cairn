import SwiftUI

struct HistoryView: View {
    @ObservedObject var store: DashboardStore
    @ObservedObject var auth: AuthManager
    var openSettings: () -> Void = {}
    @State private var selectedDay: String?

    var body: some View {
        ZStack {
            OpsBackground()
            ScrollView {
                if let history = store.history {
                    content(history: history)
                } else if let error = store.errorMessage {
                    VStack(spacing: 14) {
                        header(subtitle: nil)
                        ErrorCard(message: error, baseURL: store.baseURL) {
                            Task { await store.load() }
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 12)
                } else {
                    VStack(spacing: 14) {
                        header(subtitle: nil)
                        ProgressView()
                            .tint(Ops.orange)
                            .padding(.top, 60)
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 12)
                }
            }
            .refreshable { await store.load() }
        }
        .task { await store.refreshIfNeeded() }
        .sensoryFeedback(.selection, trigger: selectedDay)
    }

    @ViewBuilder
    private func header(subtitle: String?) -> some View {
        HStack(alignment: .center, spacing: 12) {
            Image("CairnMark")
                .resizable()
                .frame(width: 34, height: 34)
                .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
            VStack(alignment: .leading, spacing: 3) {
                Text("History")
                    .font(.custom("Sora-Bold", size: 28))
                    .foregroundStyle(Ops.bright)
                if let subtitle {
                    Text(subtitle)
                        .font(.system(size: 13, weight: .medium, design: .rounded))
                        .foregroundStyle(Ops.muted)
                }
            }
            Spacer()
            Button {
                openSettings()
            } label: {
                Image(systemName: "gearshape.fill")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Ops.muted)
                    .frame(width: 38, height: 38)
                    .background(Circle().fill(Ops.inset))
                    .overlay(Circle().stroke(Color.white.opacity(0.07), lineWidth: 1))
            }
            .buttonStyle(.opsPress)
            .accessibilityLabel("Settings")
        }
    }

    @ViewBuilder
    private func content(history: HistoryResponse) -> some View {
        let dayIndex = Dictionary(uniqueKeysWithValues: history.days.map { ($0.day, $0) })
        let initialDay = launchArgumentDay()
        let selectedKey: String = {
            if let selectedDay, dayIndex[selectedDay] != nil { return selectedDay }
            if let initialDay, dayIndex[initialDay] != nil { return initialDay }
            return history.today
        }()
        let selectedDaySummary = dayIndex[selectedKey] ?? DaySummary(day: history.today, landedWork: 0, landedLines: 0, repos: [], prs: [])
        let selectedWeekStart = DayMath.weekStart(selectedDaySummary.day)
        let selectedWeek = history.weeks.first { $0.startDay == selectedWeekStart }
            ?? WeekSummary(startDay: selectedWeekStart, landedWork: 0, landedLines: 0)
        let maxWeekWork = max(1, history.weeks.map(\.landedWork).max() ?? 1)
        let maxRepoWork = max(1, history.repoTotals.map(\.landedWork).max() ?? 1)
        let currentWeekStart = DayMath.weekStart(history.today)

        VStack(alignment: .leading, spacing: 14) {
            header(subtitle: "12 weeks to \(DayMath.label(history.today)) · \(history.dayZoneLabel)")

            VStack(alignment: .leading, spacing: 14) {
                CardHead(title: "Last 12 weeks", subtitle: "Merged PRs per day — swipe back, pick a day")
                HeatmapGrid(
                    weeks: history.weeks,
                    days: history.days,
                    today: history.today,
                    selected: selectedDaySummary.day,
                    interactive: true,
                    onSelect: { day in
                        guard day != selectedDay else { return }
                        withAnimation(.snappy(duration: 0.28, extraBounce: 0)) { selectedDay = day }
                    },
                    showWeekdayLabels: true,
                    cellSize: 44,
                    spacing: 4
                )
                .frame(maxWidth: .infinity, alignment: .leading)
                HStack(alignment: .center) {
                    Text("\(DayMath.label(history.gridStart)) – \(DayMath.label(history.today))")
                        .font(.system(size: 11, weight: .medium, design: .rounded))
                        .foregroundStyle(Ops.faint)
                    Spacer()
                    LegendRow()
                }
            }
            .opsCard()

            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 8) {
                    Text(DayMath.label(selectedDaySummary.day))
                        .font(.system(size: 18, weight: .semibold, design: .rounded))
                        .foregroundStyle(Ops.bright)
                    if selectedDaySummary.day == history.today {
                        Text("Today")
                            .font(.system(size: 11, weight: .semibold, design: .rounded))
                            .foregroundStyle(Ops.orangeWarm)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 3)
                            .background(Capsule().fill(Ops.orange.opacity(0.16)))
                    }
                    Spacer()
                }
                if selectedDaySummary.landedWork == 0 {
                    QuietDayBlock(
                        subtitle: "Week so far: \(DayMath.formatNumber(selectedWeek.landedWork)) \(DayMath.plural(selectedWeek.landedWork, "landed")) · \(DayMath.formatNumber(selectedWeek.landedLines)) \(DayMath.plural(selectedWeek.landedLines, "line"))"
                    )
                } else {
                    HStack(alignment: .top, spacing: 24) {
                        dayStat(label: "Merged", value: DayMath.formatNumber(selectedDaySummary.landedWork), suffix: DayMath.plural(selectedDaySummary.landedWork, "PR"))
                        dayStat(label: "Landed lines", value: DayMath.formatNumber(selectedDaySummary.landedLines), suffix: "")
                    }
                    VStack(spacing: 8) {
                        ForEach(selectedDaySummary.prs) { pr in
                            PRRow(pr: pr)
                        }
                    }
                }
            }
            .opsCard()

            VStack(alignment: .leading, spacing: 16) {
                CardHead(title: "Week by week", subtitle: "Last 12 weeks")
                HStack(alignment: .bottom, spacing: 4) {
                    ForEach(history.weeks) { week in
                        let height = week.landedWork == 0 ? 2.0 : max(8.0, Double(week.landedWork) / Double(maxWeekWork) * 100.0)
                        let isCurrent = week.startDay == currentWeekStart
                        VStack(spacing: 4) {
                            Text("\(week.landedWork)")
                                .font(.system(size: 9, weight: .semibold, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(isCurrent ? Ops.orangeWarm : Ops.faint)
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                            ZStack(alignment: .bottom) {
                                RoundedRectangle(cornerRadius: 4, style: .continuous)
                                    .fill(Color.white.opacity(0.05))
                                RoundedRectangle(cornerRadius: 4, style: .continuous)
                                    .fill(
                                        LinearGradient(
                                            colors: isCurrent ? [Ops.orangeWarm, Ops.orange] : [Ops.orange.opacity(0.55), Ops.orange.opacity(0.35)],
                                            startPoint: .top,
                                            endPoint: .bottom
                                        )
                                    )
                                    .frame(height: max(2, 82 * CGFloat(height / 100.0)))
                            }
                            .frame(height: 82)
                            Text(DayMath.weekLabel(week.startDay))
                                .font(.system(size: 8, weight: .medium, design: .rounded))
                                .foregroundStyle(Ops.faint)
                                .lineLimit(1)
                                .minimumScaleFactor(0.6)
                                .rotationEffect(.degrees(-45))
                                .frame(height: 22, alignment: .topLeading)
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
                .padding(.top, 4)
            }
            .opsCard()

            VStack(alignment: .leading, spacing: 14) {
                CardHead(title: "By repo", subtitle: "Last 12 weeks")
                VStack(spacing: 0) {
                    repoTablHeader
                    ForEach(history.repoTotals) { repo in
                        let pct = Int((Double(repo.landedWork) / Double(max(1, history.overall.landedWork)) * 100).rounded())
                        HStack(spacing: 8) {
                            HStack(spacing: 4) {
                                Text(repo.repoName)
                                    .font(.system(size: 14, weight: .medium, design: .rounded))
                                    .foregroundStyle(Ops.body)
                                    .lineLimit(1)
                                Image(systemName: "checkmark")
                                    .font(.system(size: 8, weight: .bold))
                                    .foregroundStyle(Ops.faint)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            Text(DayMath.formatNumber(repo.landedWork))
                                .font(.system(size: 14, weight: .semibold, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(Ops.bright)
                                .frame(width: 36, alignment: .trailing)
                            Text(DayMath.formatNumber(repo.landedLines))
                                .font(.system(size: 14, weight: .semibold, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(Ops.bright)
                                .frame(width: 68, alignment: .trailing)
                            HStack(spacing: 5) {
                                ShareBar(fraction: CGFloat(repo.landedWork) / CGFloat(maxRepoWork), width: 34)
                                Text("\(pct)%")
                                    .font(.system(size: 10, weight: .semibold, design: .rounded))
                                    .monospacedDigit()
                                    .foregroundStyle(Ops.faint)
                                    .frame(width: 30, alignment: .trailing)
                            }
                        }
                        .padding(.vertical, 9)
                        .overlay(alignment: .bottom) {
                            Rectangle().fill(Color.white.opacity(0.055)).frame(height: 1)
                        }
                    }
                    Divider().overlay(Ops.hairline).padding(.vertical, 6)
                    HStack(spacing: 8) {
                        Text("Overall")
                            .font(.system(size: 14, weight: .semibold, design: .rounded))
                            .foregroundStyle(Ops.bright)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Text(DayMath.formatNumber(history.overall.landedWork))
                            .font(.system(size: 14, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(Ops.bright)
                            .frame(width: 36, alignment: .trailing)
                        Text(DayMath.formatNumber(history.overall.landedLines))
                            .font(.system(size: 14, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(Ops.bright)
                            .frame(width: 68, alignment: .trailing)
                        HStack(spacing: 5) {
                            ShareBar(fraction: 1, width: 34, full: true)
                            Text("100%")
                                .font(.system(size: 10, weight: .semibold, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(Ops.faint)
                                .frame(width: 30, alignment: .trailing)
                        }
                    }
                }
            }
            .opsCard()
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 28)
    }

    private var repoTablHeader: some View {
        HStack(spacing: 8) {
            Text("Repo")
                .frame(maxWidth: .infinity, alignment: .leading)
            Text("PRs")
                .frame(width: 36, alignment: .trailing)
            Text("Landed lines")
                .frame(width: 68, alignment: .trailing)
            Text("Share")
                .frame(width: 69, alignment: .trailing)
        }
        .font(.system(size: 11, weight: .semibold, design: .rounded))
        .foregroundStyle(Ops.faint)
        .padding(.bottom, 10)
        .overlay(alignment: .bottom) {
            Rectangle().fill(Ops.hairline).frame(height: 1)
        }
    }

    private func dayStat(label: String, value: String, suffix: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(.system(size: 11, weight: .medium, design: .rounded))
                .foregroundStyle(Ops.faint)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(value)
                    .font(.system(size: 30, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(Ops.bright)
                    .contentTransition(.numericText())
                    .animation(.snappy(duration: 0.28, extraBounce: 0), value: value)
                if !suffix.isEmpty {
                    Text(suffix)
                        .font(.system(size: 13, weight: .semibold, design: .rounded))
                        .foregroundStyle(Ops.orangeWarm)
                }
            }
        }
    }

    private func launchArgumentDay() -> String? {
        let args = ProcessInfo.processInfo.arguments
        if let idx = args.firstIndex(of: "-day"), idx + 1 < args.count {
            return args[idx + 1]
        }
        return nil
    }
}
