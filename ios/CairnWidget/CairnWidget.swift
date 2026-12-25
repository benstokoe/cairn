import SwiftUI
import WidgetKit
import Security

private let keychainService = "com.benstokoe.cairn"

private var keychainAccessGroup: String {
    (Bundle.main.object(forInfoDictionaryKey: "CairnKeychainAccessGroup") as? String) ?? ""
}

private func keychainRead(_ account: String) -> String? {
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
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
    return String(data: data, encoding: .utf8)
}

private var baseURL: String {
    let stored = keychainRead("baseURL")?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    if !stored.isEmpty { return stored }
#if targetEnvironment(simulator)
    return "http://127.0.0.1:5173"
#else
    return "http://192.168.1.34:5174"
#endif
}

struct WidgetToday: Decodable {
    let day: String
    let landedWork: Int
    let landedLines: Int
    let streak: Int
}

struct CairnEntry: TimelineEntry {
    enum State {
        case data(WidgetToday)
        case signIn
        case unreachable
    }

    let date: Date
    let state: State
}

struct CairnProvider: TimelineProvider {
    func placeholder(in context: Context) -> CairnEntry {
        CairnEntry(
            date: Date(),
            state: .data(WidgetToday(day: "2026-12-25", landedWork: 6, landedLines: 1240, streak: 16))
        )
    }

    func getSnapshot(in context: Context, completion: @escaping (CairnEntry) -> Void) {
        Task {
            completion(await fetchEntry())
        }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<CairnEntry>) -> Void) {
        Task {
            let entry = await fetchEntry()
            let next = Calendar.current.date(byAdding: .minute, value: 30, to: Date()) ?? Date().addingTimeInterval(1800)
            completion(Timeline(entries: [entry], policy: .after(next)))
        }
    }

    private func fetchEntry() async -> CairnEntry {
        guard let session = keychainRead("session"), !session.isEmpty else {
            return CairnEntry(date: Date(), state: .signIn)
        }
        var base = baseURL
        while base.hasSuffix("/") { base.removeLast() }
        guard let url = URL(string: base + "/api/today") else {
            return CairnEntry(date: Date(), state: .signIn)
        }
        var request = URLRequest(url: url)
        request.timeoutInterval = 12
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("cairn_session=\(session)", forHTTPHeaderField: "Cookie")
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if status == 401 {
                return CairnEntry(date: Date(), state: .signIn)
            }
            guard (200..<300).contains(status) else {
                return CairnEntry(date: Date(), state: .unreachable)
            }
            let today = try JSONDecoder().decode(WidgetToday.self, from: data)
            return CairnEntry(date: Date(), state: .data(today))
        } catch {
            return CairnEntry(date: Date(), state: .unreachable)
        }
    }
}

struct CairnWidgetView: View {
    let entry: CairnEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center) {
                CairnBarsMark()
                Spacer()
                Text("CAIRN")
                    .font(.system(size: 10, weight: .bold, design: .rounded))
                    .tracking(1.4)
                    .foregroundStyle(Color(hex: 0x9A958D))
            }
            Spacer(minLength: 6)
            switch entry.state {
            case let .data(today):
                Text("\(today.landedWork)")
                    .font(.system(size: 58, weight: .heavy, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(Color(hex: 0xFF8A54))
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
                Text(today.landedWork == 1 ? "PR merged today" : "PRs merged today")
                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                    .foregroundStyle(Color(hex: 0xB3AEA6))
                Spacer(minLength: 8)
                HStack(spacing: 6) {
                    Image(systemName: "flame.fill")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundStyle(Color(hex: 0xFF9A66))
                    Text("\(today.streak) \(today.streak == 1 ? "day" : "days") streak")
                        .font(.system(size: 13, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(Color(hex: 0xF4F0E9))
                }
                .padding(.horizontal, 9)
                .padding(.vertical, 6)
                .background(
                    RoundedRectangle(cornerRadius: 9, style: .continuous)
                        .fill(Color(hex: 0xFF6B35).opacity(0.16))
                )
            case .signIn:
                Text("Sign in")
                    .font(.system(size: 28, weight: .bold, design: .rounded))
                    .foregroundStyle(Color(hex: 0xF4F0E9))
                Text("Open Cairn to connect GitHub.")
                    .font(.system(size: 12, weight: .medium, design: .rounded))
                    .foregroundStyle(Color(hex: 0xB3AEA6))
                Spacer(minLength: 8)
                Text("Today")
                    .font(.system(size: 11, weight: .semibold, design: .rounded))
                    .foregroundStyle(Color(hex: 0xFFB07C))
            case .unreachable:
                Text("—")
                    .font(.system(size: 58, weight: .heavy, design: .rounded))
                    .foregroundStyle(Color(hex: 0xF4F0E9))
                Text("Can't reach the server.")
                    .font(.system(size: 12, weight: .medium, design: .rounded))
                    .foregroundStyle(Color(hex: 0xB3AEA6))
                Spacer(minLength: 8)
                Text("Cairn")
                    .font(.system(size: 11, weight: .semibold, design: .rounded))
                    .foregroundStyle(Color(hex: 0xFFB07C))
            }
        }
        .widgetURL(URL(string: "cairn://today"))
        .containerBackground(for: .widget) {
            ZStack {
                Color(hex: 0x111112)
                RadialGradient(
                    colors: [Color(hex: 0xFF6B35).opacity(0.12), .clear],
                    center: .topTrailing,
                    startRadius: 0,
                    endRadius: 220
                )
            }
        }
    }
}

struct CairnBarsMark: View {
    var body: some View {
        VStack(spacing: 3) {
            RoundedRectangle(cornerRadius: 2, style: .continuous)
                .fill(Color(hex: 0xFF7A45))
                .frame(width: 16, height: 4)
            RoundedRectangle(cornerRadius: 2, style: .continuous)
                .fill(Color(hex: 0xF4EFE6))
                .frame(width: 24, height: 4)
            RoundedRectangle(cornerRadius: 2, style: .continuous)
                .fill(Color(hex: 0xFF7A45))
                .frame(width: 32, height: 4)
        }
        .frame(width: 32, height: 20, alignment: .center)
    }
}

private extension Color {
    init(hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: 1
        )
    }
}

@main
struct CairnWidgetBundle: WidgetBundle {
    var body: some Widget {
        CairnWidget()
    }
}

struct CairnWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "CairnTodayWidget", provider: CairnProvider()) { entry in
            CairnWidgetView(entry: entry)
        }
        .configurationDisplayName("Today")
        .description("PRs merged today and your streak.")
        .supportedFamilies([.systemSmall])
    }
}
