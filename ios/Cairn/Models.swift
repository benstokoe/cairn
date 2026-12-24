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

struct TodayResponse: Decodable {
    let generatedAt: String
    let day: String
    let landedWork: Int
    let landedLines: Int
    let repos: [RepoTotal]
    let prs: [PrSummary]
    let streak: Int
    let weekSoFar: WeekSoFar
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
