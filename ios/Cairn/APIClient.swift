import Foundation

enum APIError: LocalizedError {
    case unreachable(baseURL: String, detail: String)
    case unauthorized
    case server(status: Int, message: String)
    case decoding(String)

    var errorDescription: String? {
        switch self {
        case let .unreachable(baseURL, detail):
            return "Could not reach \(baseURL). \(detail)"
        case .unauthorized:
            return "Not signed in. Sign in with GitHub to load your data."
        case let .server(status, message):
            return message.isEmpty ? "Server returned HTTP \(status)." : message
        case let .decoding(detail):
            return "Unexpected response from the server: \(detail)"
        }
    }
}

struct APIClient {
    static var defaultBase: String {
#if targetEnvironment(simulator)
        return "http://127.0.0.1:5173"
#else
        return "http://192.168.1.34:5174"
#endif
    }

    var baseURL: String {
        let stored = KeychainStore.baseURL ?? ""
        let trimmed = stored.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? APIClient.defaultBase : trimmed
    }

    private func url(_ path: String) -> URL? {
        var base = baseURL
        while base.hasSuffix("/") { base.removeLast() }
        return URL(string: base + path)
    }

    func fetchToday() async throws -> TodayResponse {
        try await get("/api/today")
    }

    func fetchHistory() async throws -> HistoryResponse {
        try await get("/api/history")
    }

    func fetchRecords() async throws -> RecordsResponse {
        try await get("/api/records")
    }

    func fetchMilestones() async throws -> MilestonesResponse {
        try await get("/api/milestones")
    }

    func fetchPushStatus() async throws -> PushStatusResponse {
        try await get("/api/push/status")
    }

    func registerPush(token: String, environment: String, deviceId: String) async throws -> PushStatusResponse {
        try await send(
            "POST",
            "/api/push/register",
            body: ["token": token, "environment": environment, "deviceId": deviceId]
        )
    }

    func unregisterPush(deviceId: String) async throws -> PushStatusResponse {
        try await send("DELETE", "/api/push/register", body: ["deviceId": deviceId])
    }

    private func get<T: Decodable>(_ path: String) async throws -> T {
        try await request("GET", path, body: nil)
    }

    private func send<T: Decodable>(_ method: String, _ path: String, body: [String: String]) async throws -> T {
        try await request(method, path, body: body)
    }

    private func request<T: Decodable>(_ method: String, _ path: String, body: [String: String]?) async throws -> T {
        guard let target = url(path) else {
            throw APIError.unreachable(baseURL: baseURL, detail: "That is not a valid URL.")
        }
        var request = URLRequest(url: target)
        request.httpMethod = method
        request.timeoutInterval = 12
        request.cachePolicy = .reloadIgnoringLocalCacheData
        if let session = KeychainStore.session, !session.isEmpty {
            request.setValue("cairn_session=\(session)", forHTTPHeaderField: "Cookie")
        }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        }
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            let detail = (error as? URLError)?.localizedDescription ?? error.localizedDescription
            throw APIError.unreachable(baseURL: baseURL, detail: detail)
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 {
            throw APIError.unauthorized
        }
        guard (200..<300).contains(status) else {
            if let payload = try? JSONDecoder().decode(APIErrorPayload.self, from: data) {
                throw APIError.server(status: status, message: payload.error)
            }
            throw APIError.server(status: status, message: "")
        }
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw APIError.decoding(error.localizedDescription)
        }
    }
}

@MainActor
final class DashboardStore: ObservableObject {
    @Published var today: TodayResponse?
    @Published var history: HistoryResponse?
    @Published var isLoading = false
    @Published var errorMessage: String?
    @Published var unauthorized = false
    @Published var baseURL: String = APIClient().baseURL

    private let client = APIClient()

    var hasData: Bool { today != nil && history != nil }

    func reloadBaseURL() {
        baseURL = APIClient().baseURL
    }

    func setBaseURL(_ value: String) {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        let target = trimmed.isEmpty ? APIClient.defaultBase : trimmed
        KeychainStore.write(KeychainStore.baseURLAccount, value: target)
        baseURL = target
    }

    func clear() {
        today = nil
        history = nil
        errorMessage = nil
        unauthorized = false
    }

    func load() async {
        isLoading = true
        errorMessage = nil
        unauthorized = false
        do {
            async let todayTask = client.fetchToday()
            async let historyTask = client.fetchHistory()
            let (todayResult, historyResult) = try await (todayTask, historyTask)
            today = todayResult
            history = historyResult
        } catch is CancellationError {
            isLoading = false
            return
        } catch let urlError as URLError where urlError.code == .cancelled {
            isLoading = false
            return
        } catch APIError.unauthorized {
            unauthorized = true
            errorMessage = nil
        } catch {
            errorMessage = (error as? APIError)?.errorDescription ?? error.localizedDescription
        }
        isLoading = false
    }

    func refreshIfNeeded() async {
        if today == nil || history == nil {
            await load()
        }
    }
}
