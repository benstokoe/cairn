import Foundation
import Security
import WidgetKit

private nonisolated let keychainService = "com.benstokoe.cairn"

private nonisolated var keychainAccessGroup: String {
    (Bundle.main.object(forInfoDictionaryKey: "CairnKeychainAccessGroup") as? String) ?? ""
}

private nonisolated func keychainRead(_ account: String) -> String? {
    var query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: keychainService,
        kSecAttrAccount as String: account,
        kSecReturnData as String: true,
        kSecMatchLimit as String: kSecMatchLimitOne,
    ]
    let group = keychainAccessGroup
    if !group.isEmpty { query[kSecAttrAccessGroup as String] = group }
    var result: AnyObject?
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
          let data = result as? Data else { return nil }
    return String(data: data, encoding: .utf8)
}

private nonisolated var appBaseURL: String? {
    let stored = keychainRead("baseURL")?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    let raw: String
    if !stored.isEmpty {
        raw = stored
    } else {
#if targetEnvironment(simulator)
        raw = "http://127.0.0.1:5173"
#else
        raw = "http://192.168.1.34:5174"
#endif
    }
    var base = raw
    while base.hasSuffix("/") { base.removeLast() }
    return base.isEmpty ? nil : base
}

struct WidgetGoal: Decodable {
    let target: Int
    let landedWork: Int
}

struct WidgetWeekDay: Decodable {
    let day: String
    let landedWork: Int
    let landedLines: Int?
    let isToday: Bool
    let isFuture: Bool

    static func placeholders(_ count: Int) -> [WidgetWeekDay] {
        (0..<max(0, count)).map { _ in
            WidgetWeekDay(day: "", landedWork: 0, landedLines: nil, isToday: false, isFuture: false)
        }
    }
}

struct WidgetWeekSoFar: Decodable {
    let days: [WidgetWeekDay]
    let landedWork: Int
    let landedLines: Int?
}

struct WidgetToday: Decodable {
    let day: String
    let landedWork: Int
    let landedLines: Int
    let streak: Int
    let weekSoFar: WidgetWeekSoFar?
    let goal: WidgetGoal?
    let checkedIn: Bool?
    let checkedInAt: String?
    let streakAtRisk: Bool?

    init(
        day: String,
        landedWork: Int,
        landedLines: Int,
        streak: Int,
        weekSoFar: WidgetWeekSoFar? = nil,
        goal: WidgetGoal? = nil,
        checkedIn: Bool? = nil,
        checkedInAt: String? = nil,
        streakAtRisk: Bool? = nil
    ) {
        self.day = day
        self.landedWork = landedWork
        self.landedLines = landedLines
        self.streak = streak
        self.weekSoFar = weekSoFar
        self.goal = goal
        self.checkedIn = checkedIn
        self.checkedInAt = checkedInAt
        self.streakAtRisk = streakAtRisk
    }

    var weekDays: [WidgetWeekDay] {
        if let days = weekSoFar?.days, days.count == 7 { return days }
        if let days = weekSoFar?.days, !days.isEmpty {
            return days + WidgetWeekDay.placeholders(7 - days.count)
        }
        return WidgetWeekDay.placeholders(7)
    }

    var atRisk: Bool { streakAtRisk ?? (streak > 0 && landedWork == 0) }
    var isCheckedIn: Bool { checkedIn ?? false }
    var weekDaysLanded: Int { weekDays.filter { $0.landedWork > 0 }.count }
    var weekLines: Int { weekSoFar?.landedLines ?? 0 }
}

struct CheckInResult: Decodable {
    let day: String
    let checkedInAt: String?
    let created: Bool?
}

enum CairnFetchResult {
    case data(WidgetToday)
    case signIn
    case unreachable
}

enum CairnClientError: Error {
    case notSignedIn
    case unreachable
}

nonisolated enum CairnClient {
    static let widgetKinds = [
        "CairnTodayWidget",
        "CairnStreakWidget",
        "CairnWeekGoalWidget",
        "CairnCheckInWidget",
    ]

    static func reloadWidgets() {
        for kind in widgetKinds {
            WidgetCenter.shared.reloadTimelines(ofKind: kind)
        }
    }

    static func fetchToday() async -> CairnFetchResult {
        guard let session = keychainRead("session"), !session.isEmpty else {
            return .signIn
        }
        guard let base = appBaseURL, let url = URL(string: base + "/api/today") else {
            return .signIn
        }
        var request = URLRequest(url: url)
        request.timeoutInterval = 12
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("cairn_session=\(session)", forHTTPHeaderField: "Cookie")
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if status == 401 { return .signIn }
            guard (200..<300).contains(status) else { return .unreachable }
            return .data(try JSONDecoder().decode(WidgetToday.self, from: data))
        } catch {
            return .unreachable
        }
    }

    static func checkIn() async throws -> CheckInResult {
        guard let session = keychainRead("session"), !session.isEmpty else {
            throw CairnClientError.notSignedIn
        }
        guard let base = appBaseURL, let url = URL(string: base + "/api/checkin") else {
            throw CairnClientError.unreachable
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 12
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("cairn_session=\(session)", forHTTPHeaderField: "Cookie")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if status == 401 { throw CairnClientError.notSignedIn }
            guard (200..<300).contains(status) else { throw CairnClientError.unreachable }
            return try JSONDecoder().decode(CheckInResult.self, from: data)
        } catch let error as CairnClientError {
            throw error
        } catch {
            throw CairnClientError.unreachable
        }
    }
}
