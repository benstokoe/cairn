import SwiftUI

struct TodayView: View {
    @ObservedObject var store: DashboardStore
    @ObservedObject var auth: AuthManager
    var openSettings: () -> Void = {}

    var body: some View {
        ZStack {
            OpsBackground()
            ScrollView {
                if let today = store.today, let history = store.history {
                    content(today: today, history: history)
                } else if let error = store.errorMessage {
                    VStack(spacing: 14) {
                        header(dayLabel: nil)
                        ErrorCard(message: error, baseURL: store.baseURL) {
                            Task { await store.load() }
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 12)
                } else {
                    VStack(spacing: 14) {
                        header(dayLabel: nil)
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
    }

    @ViewBuilder
    private func header(dayLabel: String?, timeZoneLabel: String? = nil) -> some View {
        HStack(alignment: .center, spacing: 12) {
            Image("CairnMark")
                .resizable()
                .frame(width: 34, height: 34)
                .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
            VStack(alignment: .leading, spacing: 3) {
                Text("Today")
                    .font(.custom("Sora-Bold", size: 28))
                    .foregroundStyle(Ops.bright)
                if let dayLabel {
                    Text("\(dayLabel) · \(StreakCopy.zoneLabel(timeZoneLabel))")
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
    private func content(today: TodayResponse, history: HistoryResponse) -> some View {
        let quiet = today.landedWork == 0
        let yesterday = today.weekSoFar.days.first { $0.day == DayMath.addDays(today.day, -1) }
        let trackedRepos = history.repoTotals.count
        let totalWork = history.overall.landedWork
        let avgDay = history.days.isEmpty ? 0 : Int((Double(totalWork) / Double(history.days.count)).rounded())
        let bestDay = history.days.max { $0.landedWork < $1.landedWork }
        let maxRepoWork = max(1, today.repos.map(\.landedWork).max() ?? 0)

        VStack(alignment: .leading, spacing: 14) {
            header(dayLabel: DayMath.label(today.day), timeZoneLabel: today.dayZoneLabel)

            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                StatTile(
                    label: "PRs merged",
                    value: DayMath.formatNumber(today.landedWork),
                    unit: nil,
                    primary: true,
                    icon: "arrow.up.right",
                    iconWarm: false,
                    delta: delta(today: today.landedWork, prev: yesterday?.landedWork),
                    footnote: "\(DayMath.plural(today.landedWork, "pull request")) today"
                )
                StatTile(
                    label: "Receipt · landed lines",
                    value: DayMath.formatNumber(today.landedLines),
                    unit: nil,
                    primary: false,
                    icon: "chart.bar.fill",
                    iconWarm: false,
                    delta: delta(today: today.landedLines, prev: yesterday?.landedLines),
                    footnote: "excluding lockfiles, generated & snapshots"
                )
                StatTile(
                    label: "Tracked repos",
                    value: DayMath.formatNumber(trackedRepos),
                    unit: nil,
                    primary: false,
                    icon: nil,
                    iconWarm: false,
                    delta: nil,
                    footnote: "\(today.repos.count) \(DayMath.plural(today.repos.count, "repo")) landed work today"
                )
                StatTile(
                    label: "Streak",
                    value: DayMath.formatNumber(today.streak),
                    unit: DayMath.plural(today.streak, "day"),
                    primary: false,
                    icon: "flame.fill",
                    iconWarm: true,
                    delta: nil,
                    footnote: today.streakRuleShort
                )
            }

            VStack(alignment: .leading, spacing: 16) {
                CardHead(title: "12-week activity", subtitle: "Merged PRs per day")
                HeatmapGrid(weeks: history.weeks, days: history.days, today: history.today)
                Divider().overlay(Ops.hairline)
                HStack(alignment: .top) {
                    miniStat(label: "Total landed", value: DayMath.formatNumber(totalWork))
                    Spacer(minLength: 8)
                    miniStat(label: "Daily average", value: DayMath.formatNumber(avgDay))
                    Spacer(minLength: 8)
                    miniStat(
                        label: "Best day",
                        value: bestDay.map { "\(DayMath.formatNumber($0.landedWork))" } ?? "0",
                        suffix: bestDay.map { DayMath.label($0.day) } ?? ""
                    )
                }
            }
            .opsCard()

            VStack(alignment: .leading, spacing: 14) {
                CardHead(
                    title: quiet ? "Today" : "Today's merges",
                    subtitle: "\(today.landedWork) \(DayMath.plural(today.landedWork, "PR"))"
                )
                if quiet {
                    QuietDayBlock(subtitle: "No merged pull requests today.")
                    QuietWeekStrip(weekSoFar: today.weekSoFar)
                } else {
                    VStack(spacing: 8) {
                        ForEach(today.prs) { pr in
                            PRRow(pr: pr)
                        }
                    }
                }
            }
            .opsCard()

            VStack(alignment: .leading, spacing: 14) {
                CardHead(title: "By repo", subtitle: "Today")
                VStack(spacing: 0) {
                    repoTablHeader
                    if today.repos.isEmpty {
                        Text("Nothing landed today — quiet day.")
                            .font(.system(size: 13, weight: .medium, design: .rounded))
                            .foregroundStyle(Ops.muted)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.vertical, 12)
                    } else {
                        ForEach(today.repos) { repo in
                            repoRow(repo: repo, maxWork: maxRepoWork)
                        }
                    }
                    Divider().overlay(Ops.hairline).padding(.vertical, 6)
                    HStack(spacing: 8) {
                        Text("Overall")
                            .font(.system(size: 14, weight: .semibold, design: .rounded))
                            .foregroundStyle(Ops.bright)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Text(DayMath.formatNumber(today.landedWork))
                            .font(.system(size: 14, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(Ops.bright)
                            .frame(width: 40, alignment: .trailing)
                        Text(DayMath.formatNumber(today.landedLines))
                            .font(.system(size: 14, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(Ops.bright)
                            .frame(width: 84, alignment: .trailing)
                        ShareBar(fraction: quiet ? 0 : 1, width: 48, full: !quiet)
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
                .frame(width: 40, alignment: .trailing)
            Text("Landed lines")
                .frame(width: 84, alignment: .trailing)
            Text("Share")
                .frame(width: 48, alignment: .trailing)
        }
        .font(.system(size: 11, weight: .semibold, design: .rounded))
        .foregroundStyle(Ops.faint)
        .padding(.bottom, 10)
        .overlay(alignment: .bottom) {
            Rectangle().fill(Ops.hairline).frame(height: 1)
        }
    }

    private func repoRow(repo: RepoTotal, maxWork: Int) -> some View {
        HStack(spacing: 8) {
            Text(repo.repoName)
                .font(.system(size: 14, weight: .medium, design: .rounded))
                .foregroundStyle(Ops.body)
                .lineLimit(1)
                .frame(maxWidth: .infinity, alignment: .leading)
            Text(DayMath.formatNumber(repo.landedWork))
                .font(.system(size: 14, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(Ops.bright)
                .frame(width: 40, alignment: .trailing)
            Text(DayMath.formatNumber(repo.landedLines))
                .font(.system(size: 14, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(Ops.bright)
                .frame(width: 84, alignment: .trailing)
            ShareBar(fraction: CGFloat(repo.landedWork) / CGFloat(maxWork), width: 48)
        }
        .padding(.vertical, 9)
        .overlay(alignment: .bottom) {
            Rectangle().fill(Color.white.opacity(0.055)).frame(height: 1)
        }
    }

    private func miniStat(label: String, value: String, suffix: String = "") -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(.system(size: 11, weight: .medium, design: .rounded))
                .foregroundStyle(Ops.faint)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(value)
                    .font(.system(size: 24, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(Ops.bright)
                if !suffix.isEmpty {
                    Text(suffix)
                        .font(.system(size: 12, weight: .semibold, design: .rounded))
                        .foregroundStyle(Ops.orangeWarm)
                }
            }
            .lineLimit(1)
            .minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func delta(today: Int, prev: Int?) -> (text: String, up: Bool?, flat: Bool)? {
        guard let prev else { return nil }
        let diff = today - prev
        if diff == 0 { return ("same as yesterday", nil, true) }
        let up = diff > 0
        return ("\(up ? "▲ +" : "▼ −")\(DayMath.formatNumber(abs(diff))) vs yesterday", up, false)
    }
}

struct StatTile: View {
    let label: String
    let value: String
    let unit: String?
    let primary: Bool
    let icon: String?
    let iconWarm: Bool
    let delta: (text: String, up: Bool?, flat: Bool)?
    let footnote: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 6) {
                Text(label)
                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                    .foregroundStyle(Color(hex: 0xB3AEA6))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Spacer(minLength: 2)
                if let icon {
                    Image(systemName: icon)
                        .font(.system(size: 11, weight: .bold))
                        .foregroundStyle(iconWarm ? Color(hex: 0xFF9A66) : Color(hex: 0xC2BDB5))
                        .frame(width: 26, height: 26)
                        .background(
                            RoundedRectangle(cornerRadius: 9, style: .continuous)
                                .fill(iconWarm ? Ops.orange.opacity(0.16) : Color.white.opacity(0.05))
                        )
                }
            }
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text(value)
                    .font(.system(size: 46, weight: .heavy, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(primary ? Ops.orangeLight : Ops.bright)
                    .contentTransition(.numericText())
                    .animation(.snappy(duration: 0.3, extraBounce: 0), value: value)
                    .lineLimit(1)
                    .minimumScaleFactor(0.55)
                if let unit {
                    Text(unit)
                        .font(.system(size: 14, weight: .semibold, design: .rounded))
                        .foregroundStyle(Ops.orangeWarm)
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                if let delta {
                    if delta.flat {
                        deltaChip(delta.text, color: Color(hex: 0xC4BEB6), bg: Color.white.opacity(0.07))
                    } else {
                        deltaChip(delta.text, color: Ops.orangeWarm, bg: Ops.orange.opacity(0.13))
                    }
                }
                Text(footnote)
                    .font(.system(size: 11, weight: .medium, design: .rounded))
                    .foregroundStyle(Color(hex: 0x918C84))
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .padding(16)
        .background(
            RoundedRectangle(cornerRadius: Ops.tileRadius, style: .continuous)
                .fill(Ops.card)
        )
        .overlay(
            RoundedRectangle(cornerRadius: Ops.tileRadius, style: .continuous)
                .stroke(Ops.cardBorder, lineWidth: 1)
        )
    }

    private func deltaChip(_ text: String, color: Color, bg: Color) -> some View {
        Text(text)
            .font(.system(size: 10, weight: .semibold, design: .rounded))
            .monospacedDigit()
            .foregroundStyle(color)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .background(Capsule().fill(bg))
    }
}
