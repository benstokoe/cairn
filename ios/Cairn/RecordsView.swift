import SwiftUI

struct RecordsView: View {
    @State private var response: RecordsResponse?
    @State private var errorMessage: String?
    @State private var loading = true
    @State private var reloadToken = 0

    var body: some View {
        ZStack {
            OpsBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    SheetHeader(title: "Records", subtitle: subtitle)
                    content
                }
                .padding(20)
                .padding(.bottom, 12)
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .presentationBackground(Ops.bg)
        .task(id: reloadToken) { await load() }
    }

    private var subtitle: String? {
        guard let response else { return nil }
        return "Since \(DayMath.label(response.earliestDay))"
    }

    @ViewBuilder
    private var content: some View {
        if loading && response == nil {
            ProgressView()
                .tint(Ops.orange)
                .frame(maxWidth: .infinity)
                .padding(.top, 70)
        } else if let errorMessage, response == nil {
            InlineErrorCard(message: errorMessage) { reloadToken += 1 }
        } else if let response {
            if !response.newRecords.isEmpty {
                newRecordsCard(response.newRecords)
            }
            personalBests(response.personalRecords)
        }
    }

    private func newRecordsCard(_ records: [NewRecord]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("New today")
                .font(.system(size: 15, weight: .semibold, design: .rounded))
                .foregroundStyle(Ops.bright)
            ForEach(records) { record in
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(recordTitle(record))
                            .font(.system(size: 14, weight: .medium, design: .rounded))
                            .foregroundStyle(Ops.body)
                        Text(recordDetail(record))
                            .font(.system(size: 12, weight: .medium, design: .rounded))
                            .foregroundStyle(Ops.faint)
                    }
                    Spacer(minLength: 8)
                    Text(recordValue(record))
                        .font(.system(size: 17, weight: .bold, design: .rounded))
                        .foregroundStyle(Ops.orangeWarm)
                        .monospacedDigit()
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(Ops.orange.opacity(0.10))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Ops.orange.opacity(0.28), lineWidth: 1)
        )
    }

    @ViewBuilder
    private func personalBests(_ records: PersonalRecords) -> some View {
        let tiles = bestTiles(records)
        if tiles.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Text("No records yet")
                    .font(.system(size: 17, weight: .semibold, design: .rounded))
                    .foregroundStyle(Ops.bright)
                Text("Your first merged PR sets the first one.")
                    .font(.system(size: 14, weight: .medium, design: .rounded))
                    .foregroundStyle(Ops.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .opsCard()
        } else {
            Text("Personal bests")
                .font(.system(size: 15, weight: .semibold, design: .rounded))
                .foregroundStyle(Ops.bright)
                .padding(.top, 4)
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                ForEach(tiles) { tile in
                    VStack(alignment: .leading, spacing: 5) {
                        Text(tile.label)
                            .font(.system(size: 12, weight: .semibold, design: .rounded))
                            .foregroundStyle(Ops.faint)
                        Text(tile.value)
                            .font(.system(size: 23, weight: .bold, design: .rounded))
                            .foregroundStyle(Ops.bright)
                            .monospacedDigit()
                            .minimumScaleFactor(0.8)
                            .lineLimit(1)
                        Text(tile.detail)
                            .font(.system(size: 12, weight: .medium, design: .rounded))
                            .foregroundStyle(Ops.muted)
                            .lineLimit(2)
                    }
                    .frame(maxWidth: .infinity, minHeight: 104, alignment: .topLeading)
                    .padding(14)
                    .background(
                        RoundedRectangle(cornerRadius: Ops.tileRadius, style: .continuous)
                            .fill(Ops.card)
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: Ops.tileRadius, style: .continuous)
                            .stroke(Ops.cardBorder, lineWidth: 1)
                    )
                }
            }
            if let streak = records.longestStreak {
                HStack(alignment: .center, spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Longest streak")
                            .font(.system(size: 12, weight: .semibold, design: .rounded))
                            .foregroundStyle(Ops.faint)
                        Text("\(streak.length) \(DayMath.plural(streak.length, "day"))")
                            .font(.system(size: 23, weight: .bold, design: .rounded))
                            .foregroundStyle(Ops.bright)
                        Text(streakDetail(streak))
                            .font(.system(size: 12, weight: .medium, design: .rounded))
                            .foregroundStyle(Ops.muted)
                    }
                    Spacer()
                    Image(systemName: "flame.fill")
                        .font(.system(size: 20, weight: .semibold))
                        .foregroundStyle(Ops.orange)
                }
                .opsCard()
            }
        }
    }

    private func bestTiles(_ r: PersonalRecords) -> [BestTile] {
        var tiles: [BestTile] = []
        if let best = r.bestDay {
            tiles.append(BestTile(
                id: "day",
                label: "Best day",
                value: "\(DayMath.formatNumber(best.landedWork)) \(DayMath.plural(best.landedWork, "PR"))",
                detail: "\(DayMath.label(best.day)) · \(DayMath.formatNumber(best.landedLines)) lines"
            ))
        }
        if let best = r.bestDayLines {
            tiles.append(BestTile(
                id: "day-lines",
                label: "Most lines in a day",
                value: "\(DayMath.formatNumber(best.landedLines)) lines",
                detail: "\(DayMath.label(best.day)) · \(DayMath.formatNumber(best.landedWork)) \(DayMath.plural(best.landedWork, "PR"))"
            ))
        }
        if let best = r.bestWeek {
            tiles.append(BestTile(
                id: "week",
                label: best.inProgress ? "Best week so far" : "Best week",
                value: "\(DayMath.formatNumber(best.landedWork)) \(DayMath.plural(best.landedWork, "PR"))",
                detail: "\(DayMath.weekLabel(best.startDay)) – \(DayMath.weekLabel(best.endDay))"
            ))
        }
        if let best = r.bestMonth {
            tiles.append(BestTile(
                id: "month",
                label: "Best month",
                value: "\(DayMath.formatNumber(best.landedWork)) \(DayMath.plural(best.landedWork, "PR"))",
                detail: "\(DayMath.monthLabel(best.month)) · \(best.days) active \(DayMath.plural(best.days, "day"))"
            ))
        }
        return tiles
    }

    private func streakDetail(_ streak: StreakBest) -> String {
        let range = "\(DayMath.weekLabel(streak.startDay)) – \(DayMath.weekLabel(streak.endDay))"
        return streak.current ? "\(range) · current run" : range
    }

    private func recordTitle(_ record: NewRecord) -> String {
        switch record.kind {
        case "day": return "Most PRs in a day"
        case "day-lines": return "Most lines in a day"
        case "week": return "Most PRs in a week"
        case "month": return "Most PRs in a month"
        case "streak": return "Longest streak"
        default: return record.kind
        }
    }

    private func recordValue(_ record: NewRecord) -> String {
        switch record.kind {
        case "day", "week", "month":
            return "\(DayMath.formatNumber(record.value)) \(DayMath.plural(record.value, "PR"))"
        case "day-lines":
            return "\(DayMath.formatNumber(record.value)) lines"
        case "streak":
            return "\(record.value) \(DayMath.plural(record.value, "day"))"
        default:
            return "\(record.value)"
        }
    }

    private func recordDetail(_ record: NewRecord) -> String {
        let previous = record.priorValue == 0
            ? "First record"
            : "Previous \(DayMath.formatNumber(record.priorValue)) on \(DayMath.label(record.priorDay))"
        return previous
    }

    private func load() async {
        loading = true
        errorMessage = nil
        do {
            response = try await APIClient().fetchRecords()
        } catch {
            if response == nil {
                errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            }
        }
        loading = false
    }
}

private struct BestTile: Identifiable {
    let id: String
    let label: String
    let value: String
    let detail: String
}
