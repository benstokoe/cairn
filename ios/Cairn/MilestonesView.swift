import SwiftUI

struct MilestonesView: View {
    @State private var response: MilestonesResponse?
    @State private var errorMessage: String?
    @State private var loading = true
    @State private var reloadToken = 0

    var body: some View {
        ZStack {
            OpsBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    SheetHeader(title: "Milestones", subtitle: subtitle)
                    content
                }
                .padding(20)
                .padding(.bottom, 12)
            }
        }
        .presentationDetents([.large, .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(Ops.bg)
        .task(id: reloadToken) { await load() }
    }

    private var subtitle: String? {
        guard let response else { return nil }
        return "Since \(DayMath.label(response.earliestDay)) · Europe/London"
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
            totalsCard(response)
            nextCard(response)
            crossedCard(response)
        }
    }

    private func totalsCard(_ r: MilestonesResponse) -> some View {
        HStack(spacing: 0) {
            totalColumn(value: DayMath.formatNumber(r.totals.prs), label: "PRs merged")
            divider
            totalColumn(value: DayMath.formatNumber(r.totals.lines), label: "lines landed")
            divider
            totalColumn(value: "\(r.streak)", label: DayMath.plural(r.streak, "day") + " streak")
        }
        .opsCard()
    }

    private var divider: some View {
        Rectangle()
            .fill(Color.white.opacity(0.07))
            .frame(width: 1, height: 34)
    }

    private func totalColumn(value: String, label: String) -> some View {
        VStack(spacing: 4) {
            Text(value)
                .font(.system(size: 20, weight: .bold, design: .rounded))
                .foregroundStyle(Ops.bright)
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.75)
            Text(label)
                .font(.system(size: 11, weight: .semibold, design: .rounded))
                .foregroundStyle(Ops.faint)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
        }
        .frame(maxWidth: .infinity)
    }

    private func nextCard(_ r: MilestonesResponse) -> some View {
        let nextItems = [r.next.prs, r.next.lines, r.next.streak]
        return VStack(alignment: .leading, spacing: 14) {
            Text("Next")
                .font(.system(size: 15, weight: .semibold, design: .rounded))
                .foregroundStyle(Ops.bright)
            ForEach(Array(nextItems.enumerated()), id: \.offset) { _, item in
                nextRow(item)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .opsCard()
    }

    private func nextRow(_ item: NextMilestone) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(alignment: .firstTextBaseline) {
                Text(nextTitle(item))
                    .font(.system(size: 14, weight: .semibold, design: .rounded))
                    .foregroundStyle(Ops.body)
                Spacer(minLength: 8)
                Text("\(DayMath.formatNumber(item.current)) / \(DayMath.formatNumber(item.threshold))")
                    .font(.system(size: 13, weight: .semibold, design: .rounded))
                    .foregroundStyle(Ops.muted)
                    .monospacedDigit()
            }
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule()
                        .fill(Color.white.opacity(0.07))
                    Capsule()
                        .fill(LinearGradient(
                            colors: [Ops.orange, Ops.orangeWarm],
                            startPoint: .leading,
                            endPoint: .trailing
                        ))
                        .frame(width: max(6, geo.size.width * min(max(item.progress, 0), 1)))
                }
            }
            .frame(height: 6)
            HStack(alignment: .firstTextBaseline) {
                Text(nextDetail(item))
                    .font(.system(size: 12, weight: .medium, design: .rounded))
                    .foregroundStyle(Ops.faint)
                Spacer(minLength: 8)
                if let projected = item.projectedDay {
                    Text("Around \(DayMath.label(projected))")
                        .font(.system(size: 12, weight: .medium, design: .rounded))
                        .foregroundStyle(Ops.faint)
                }
            }
        }
    }

    private func nextTitle(_ item: NextMilestone) -> String {
        switch item.kind {
        case "prs": return "\(DayMath.formatNumber(item.threshold)) \(DayMath.plural(item.threshold, "PR")) merged"
        case "lines": return "\(DayMath.formatNumber(item.threshold)) \(DayMath.plural(item.threshold, "landed line"))"
        case "streak": return "\(item.threshold)-day streak"
        default: return "\(DayMath.formatNumber(item.threshold))"
        }
    }

    private func nextDetail(_ item: NextMilestone) -> String {
        guard item.remaining > 0 else { return "Ready to land" }
        switch item.kind {
        case "prs": return "\(DayMath.formatNumber(item.remaining)) more \(DayMath.plural(item.remaining, "PR")) to go"
        case "lines": return "\(DayMath.formatNumber(item.remaining)) more \(DayMath.plural(item.remaining, "line")) to go"
        case "streak": return "\(item.remaining) more \(DayMath.plural(item.remaining, "day")) to go"
        default: return "\(DayMath.formatNumber(item.remaining)) to go"
        }
    }

    private func crossedCard(_ r: MilestonesResponse) -> some View {
        let crossed = r.crossed.reversed()
        return VStack(alignment: .leading, spacing: 12) {
            Text("Crossed")
                .font(.system(size: 15, weight: .semibold, design: .rounded))
                .foregroundStyle(Ops.bright)
            if crossed.isEmpty {
                Text("No milestones yet. Your first merged PR crosses the first one.")
                    .font(.system(size: 14, weight: .medium, design: .rounded))
                    .foregroundStyle(Ops.muted)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                ForEach(Array(crossed)) { milestone in
                    HStack(alignment: .center, spacing: 12) {
                        Circle()
                            .fill(milestone.achievedDay == r.today ? Ops.orangeWarm : Ops.orange)
                            .frame(width: 8, height: 8)
                        Text(milestoneTitle(milestone))
                            .font(.system(size: 14, weight: .semibold, design: .rounded))
                            .foregroundStyle(Ops.body)
                        Spacer(minLength: 8)
                        Text(milestone.achievedDay == r.today ? "Today" : DayMath.label(milestone.achievedDay))
                            .font(.system(size: 12, weight: .medium, design: .rounded))
                            .foregroundStyle(milestone.achievedDay == r.today ? Ops.orangeWarm : Ops.faint)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .opsCard()
    }

    private func milestoneTitle(_ milestone: CrossedMilestone) -> String {
        switch milestone.kind {
        case "prs": return "\(DayMath.formatNumber(milestone.threshold)) \(DayMath.plural(milestone.threshold, "PR")) merged"
        case "lines": return "\(DayMath.formatNumber(milestone.threshold)) \(DayMath.plural(milestone.threshold, "landed line"))"
        case "streak": return "\(milestone.threshold)-day streak"
        default: return "\(DayMath.formatNumber(milestone.threshold))"
        }
    }

    private func load() async {
        loading = true
        errorMessage = nil
        do {
            response = try await APIClient().fetchMilestones()
        } catch {
            if response == nil {
                errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            }
        }
        loading = false
    }
}
