import SwiftUI

enum AppSheet: String, Identifiable {
    case settings
    case records
    case milestones

    var id: String { rawValue }
}

@MainActor
final class AppRouter: ObservableObject {
    @Published var tab: Int = 0
    @Published var sheet: AppSheet?

    @discardableResult
    func open(_ url: URL) -> Bool {
        guard url.scheme == "cairn", let host = url.host?.lowercased() else { return false }
        switch host {
        case "auth":
            return false
        case "today":
            tab = 0
            sheet = nil
        case "history":
            tab = 1
            sheet = nil
        case "records":
            sheet = .records
        case "milestones":
            sheet = .milestones
        case "settings":
            sheet = .settings
        default:
            return false
        }
        return true
    }

    func open(deepLink: String) {
        guard let url = URL(string: deepLink) else { return }
        _ = open(url)
    }

    func open(named name: String) {
        guard let url = URL(string: "cairn://\(name)") else { return }
        _ = open(url)
    }
}
