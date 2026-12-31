import Foundation

struct RepoTotal: Decodable, Identifiable {
    let repo: String
    let repoName: String
    let landedWork: Int
    let landedLines: Int

    var id: String { repo }
}

struct PrSummary: Decodable, Identifiable {
    let repo: String
    let repoName: String
    let number: Int
    let title: String
    let url: String
    let mergedAt: String
    let author: String
    let landedLines: Int

    var id: String { "\(repo)#\(number)" }
}

struct DaySummary: Decodable, Identifiable {
    let day: String
    let landedWork: Int
    let landedLines: Int
    let repos: [RepoTotal]
    let prs: [PrSummary]

    var id: String { day }
}

struct WeekSummary: Decodable, Identifiable {
    let startDay: String
    let landedWork: Int
    let landedLines: Int

    var id: String { startDay }
}

struct WeekDay: Decodable, Identifiable {
    let day: String
    let landedWork: Int
    let landedLines: Int
    let isToday: Bool
    let isFuture: Bool

    var id: String { day }
}

struct WeekSoFar: Decodable {
    let days: [WeekDay]
    let landedWork: Int
    let landedLines: Int
}

struct StreakConfigResponse: Decodable {
    let timeZone: String?
    let restDays: [Int]?
    let graceDays: Int?
    let graceWindowDays: Int?
}

enum StreakCopy {
    private static let weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

    static func zoneLabel(_ label: String?) -> String {
        let trimmed = label?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return trimmed.isEmpty ? "Europe/London" : trimmed
    }

    static func short(config: StreakConfigResponse?) -> String {
        let restDays = Array(Set((config?.restDays ?? [5, 6]).filter { (0...6).contains($0) })).sorted()
        let graceDays = config?.graceDays ?? 1
        let windowDays = config?.graceWindowDays ?? 7
        let rest: String
        if restDays.isEmpty {
            rest = "no rest days"
        } else if restDays.count == 7 {
            rest = "every day is a rest day"
        } else {
            rest = "rest " + restDays.map { weekdayLabels[$0] }.joined(separator: ", ")
        }
        let grace = graceDays == 0 ? "no grace days" : "\(graceDays) grace/\(windowDays)d"
        return "Active days only · \(rest) · \(grace)"
    }
}

struct TodayResponse: Decodable {
    let generatedAt: String
    let day: String
    let landedWork: Int
    let landedLines: Int
    let repos: [RepoTotal]
    let prs: [PrSummary]
    let streak: Int
    let timeZone: String?
    let timeZoneLabel: String?
    let streakConfig: StreakConfigResponse?
    let weekSoFar: WeekSoFar

    var dayZoneLabel: String { StreakCopy.zoneLabel(timeZoneLabel) }
    var streakRuleShort: String { StreakCopy.short(config: streakConfig) }
}

struct OverallTotal: Decodable {
    let landedWork: Int
    let landedLines: Int
}

struct HistoryResponse: Decodable {
    let generatedAt: String
    let today: String
    let gridStart: String
    let days: [DaySummary]
    let weeks: [WeekSummary]
    let repoTotals: [RepoTotal]
    let overall: OverallTotal
    let streak: Int
    let timeZone: String?
    let timeZoneLabel: String?
    let streakConfig: StreakConfigResponse?

    var dayZoneLabel: String { StreakCopy.zoneLabel(timeZoneLabel) }
}

struct DayBest: Decodable {
    let day: String
    let landedWork: Int
    let landedLines: Int
}

struct WeekBest: Decodable {
    let startDay: String
    let endDay: String
    let landedWork: Int
    let landedLines: Int
    let inProgress: Bool
}

struct MonthBest: Decodable {
    let month: String
    let landedWork: Int
    let landedLines: Int
    let days: Int
    let totalDays: Int
}

struct StreakBest: Decodable {
    let length: Int
    let startDay: String
    let endDay: String
    let current: Bool
}

struct PersonalRecords: Decodable {
    let bestDay: DayBest?
    let bestDayLines: DayBest?
    let bestWeek: WeekBest?
    let bestMonth: MonthBest?
    let longestStreak: StreakBest?
}

struct NewRecord: Decodable, Identifiable {
    let kind: String
    let value: Int
    let priorValue: Int
    let priorDay: String

    var id: String { kind }
}

struct RecordsResponse: Decodable {
    let today: String
    let earliestDay: String
    let personalRecords: PersonalRecords
    let newRecords: [NewRecord]
}

struct MilestoneTotals: Decodable {
    let prs: Int
    let lines: Int
}

struct CrossedMilestone: Decodable, Identifiable {
    let id: String
    let kind: String
    let threshold: Int
    let achievedDay: String
}

struct NextMilestone: Decodable {
    let kind: String
    let threshold: Int
    let current: Int
    let from: Int
    let remaining: Int
    let progress: Double
    let projectedDay: String?
}

struct MilestonesNext: Decodable {
    let prs: NextMilestone
    let lines: NextMilestone
    let streak: NextMilestone
}

struct MilestonesResponse: Decodable {
    let today: String
    let earliestDay: String
    let totals: MilestoneTotals
    let streak: Int
    let crossed: [CrossedMilestone]
    let next: MilestonesNext
    let nextUp: NextMilestone
}

struct PushStatusResponse: Decodable {
    let configured: Bool
    let missing: [String]?
    let devices: Int
}

struct APIErrorPayload: Decodable {
    let error: String
}

enum DayMath {
    private static let isoFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    private static let dayLabelFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_GB")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "EEE d MMM"
        return f
    }()

    private static let weekLabelFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_GB")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "d MMM"
        return f
    }()

    static func date(from day: String) -> Date {
        isoFormatter.date(from: day) ?? Date(timeIntervalSince1970: 0)
    }

    static func day(from date: Date) -> String {
        isoFormatter.string(from: date)
    }

    static func addDays(_ day: String, _ delta: Int) -> String {
        let d = date(from: day)
        return DayMath.day(from: d.addingTimeInterval(Double(delta) * 86_400))
    }

    static func weekStart(_ day: String) -> String {
        let calendar = Calendar(identifier: .gregorian)
        var comps = calendar.dateComponents([.weekday], from: date(from: day))
        let weekday = comps.weekday ?? 2
        let mondayOffset = ((weekday + 5) % 7)
        comps = DateComponents()
        return DayMath.addDays(day, -mondayOffset)
    }

    static func label(_ day: String) -> String {
        dayLabelFormatter.string(from: date(from: day))
    }

    static func weekLabel(_ day: String) -> String {
        weekLabelFormatter.string(from: date(from: day))
    }

    static func heatLevel(_ work: Int) -> Int {
        if work <= 0 { return 0 }
        if work == 1 { return 1 }
        if work <= 3 { return 2 }
        if work <= 6 { return 3 }
        return 4
    }

    static func plural(_ count: Int, _ single: String, _ many: String? = nil) -> String {
        count == 1 ? single : (many ?? single + "s")
    }

    private static let monthLabelFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_GB")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "MMM yyyy"
        return f
    }()

    static func monthLabel(_ month: String) -> String {
        let parts = month.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 2 else { return month }
        var comps = DateComponents()
        comps.year = parts[0]
        comps.month = parts[1]
        comps.day = 1
        let calendar = Calendar(identifier: .gregorian)
        guard let date = calendar.date(from: comps) else { return month }
        return monthLabelFormatter.string(from: date)
    }

    private static let numberFormatter: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_GB")
        f.numberStyle = .decimal
        return f
    }()

    static func formatNumber(_ value: Int) -> String {
        numberFormatter.string(from: NSNumber(value: value)) ?? "\(value)"
    }
}
