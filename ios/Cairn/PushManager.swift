import Foundation
import UIKit
import UserNotifications

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        MainActor.assumeIsolated {
            PushManager.shared.didRegister(deviceToken: deviceToken)
        }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        MainActor.assumeIsolated {
            PushManager.shared.didFailToRegister(error: error)
        }
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound, .list])
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let payload = UncheckedSendable(value: (response.notification.request.content.userInfo, completionHandler))
        Task { @MainActor in
            PushManager.shared.handleNotificationTap(userInfo: payload.value.0)
            payload.value.1()
        }
    }
}

private nonisolated struct UncheckedSendable<T>: @unchecked Sendable {
    let value: T
}

@MainActor
final class PushManager: ObservableObject {
    static let shared = PushManager()

    private enum Keys {
        static let enabled = "cairn.push.enabled"
        static let token = "cairn.push.token"
        static let deviceId = "cairn.push.deviceId"
    }

    @Published private(set) var notificationsEnabled: Bool
    @Published private(set) var authorizationStatus: UNAuthorizationStatus = .notDetermined
    @Published private(set) var serverConfigured: Bool?
    @Published private(set) var serverDevices: Int = 0
    @Published private(set) var errorMessage: String?
    @Published private(set) var isWorking: Bool = false
    @Published var pendingDeepLink: String?

    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        self.notificationsEnabled = defaults.bool(forKey: Keys.enabled)
    }

    var deviceId: String {
        if let existing = defaults.string(forKey: Keys.deviceId), !existing.isEmpty {
            return existing
        }
        let id = "ios-" + UUID().uuidString.lowercased()
        defaults.set(id, forKey: Keys.deviceId)
        return id
    }

    var apnsToken: String? {
        get { defaults.string(forKey: Keys.token) }
        set {
            if let newValue, !newValue.isEmpty {
                defaults.set(newValue, forKey: Keys.token)
            } else {
                defaults.removeObject(forKey: Keys.token)
            }
        }
    }

    var isAuthorized: Bool {
        authorizationStatus == .authorized || authorizationStatus == .provisional || authorizationStatus == .ephemeral
    }

    private var environment: String {
#if DEBUG
        return "sandbox"
#else
        return "production"
#endif
    }

    func refreshAuthorization() async {
        let status: UNAuthorizationStatus = await withCheckedContinuation { continuation in
            UNUserNotificationCenter.current().getNotificationSettings { settings in
                continuation.resume(returning: settings.authorizationStatus)
            }
        }
        authorizationStatus = status
    }

    func syncOnLaunch() async {
        await refreshAuthorization()
        if notificationsEnabled && !isAuthorized {
            notificationsEnabled = false
            defaults.set(false, forKey: Keys.enabled)
            return
        }
        guard notificationsEnabled else { return }
        if apnsToken != nil {
            await syncRegistration()
        }
        UIApplication.shared.registerForRemoteNotifications()
    }

    func refreshStatus() async {
        await refreshAuthorization()
        if notificationsEnabled && !isAuthorized {
            notificationsEnabled = false
            defaults.set(false, forKey: Keys.enabled)
        }
        guard let session = KeychainStore.session, !session.isEmpty else { return }
        do {
            let status = try await APIClient().fetchPushStatus()
            serverConfigured = status.configured
            serverDevices = status.devices
        } catch APIError.unauthorized {
            return
        } catch {
            // Status is supporting information; registration errors are surfaced separately.
        }
    }

    func setEnabled(_ enabled: Bool) {
        guard !isWorking else { return }
        Task { await applyEnabled(enabled) }
    }

    private func applyEnabled(_ enabled: Bool) async {
        guard !isWorking else { return }
        isWorking = true
        errorMessage = nil
        defer { isWorking = false }

        if enabled {
            do {
                let granted = try await UNUserNotificationCenter.current()
                    .requestAuthorization(options: [.alert, .badge, .sound])
                await refreshAuthorization()
                guard granted || isAuthorized else {
                    notificationsEnabled = false
                    defaults.set(false, forKey: Keys.enabled)
                    errorMessage = authorizationStatus == .denied
                        ? "Allow notifications for Cairn in iPhone Settings to turn this on."
                        : "Notifications were not allowed on this iPhone."
                    return
                }
                notificationsEnabled = true
                defaults.set(true, forKey: Keys.enabled)
                UIApplication.shared.registerForRemoteNotifications()
                if apnsToken != nil {
                    await syncRegistration()
                }
            } catch {
                notificationsEnabled = false
                defaults.set(false, forKey: Keys.enabled)
                errorMessage = "Could not turn on notifications: \(error.localizedDescription)"
            }
            return
        }

        notificationsEnabled = false
        defaults.set(false, forKey: Keys.enabled)
        UIApplication.shared.unregisterForRemoteNotifications()
        guard let session = KeychainStore.session, !session.isEmpty else {
            apnsToken = nil
            return
        }
        do {
            let status = try await APIClient().unregisterPush(deviceId: deviceId)
            serverConfigured = status.configured
            serverDevices = status.devices
            apnsToken = nil
        } catch APIError.unauthorized {
            return
        } catch {
            errorMessage = "Notifications are off on this iPhone, but Cairn could not update the server. \(error.localizedDescription)"
        }
    }

    func syncRegistration() async {
        guard notificationsEnabled, let token = apnsToken, !token.isEmpty else { return }
        guard let session = KeychainStore.session, !session.isEmpty else { return }
        do {
            let status = try await APIClient().registerPush(
                token: token,
                environment: environment,
                deviceId: deviceId
            )
            serverConfigured = status.configured
            serverDevices = status.devices
            errorMessage = nil
        } catch APIError.unauthorized {
            return
        } catch {
            errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }

    func unregisterForSignOut(session: String) async {
        guard notificationsEnabled || apnsToken != nil, !session.isEmpty else { return }
        do {
            let status = try await APIClient(sessionOverride: session).unregisterPush(deviceId: deviceId)
            serverConfigured = status.configured
            serverDevices = status.devices
        } catch {
            // Sign-out should not be blocked by an unreachable server.
        }
    }

    func didRegister(deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        guard !hex.isEmpty else { return }
        apnsToken = hex
        errorMessage = nil
        Task { await syncRegistration() }
    }

    func didFailToRegister(error: Error) {
        guard notificationsEnabled else { return }
        errorMessage = "This iPhone could not register for push: \(error.localizedDescription)"
    }

    func handleNotificationTap(userInfo: [AnyHashable: Any]) {
        if let link = userInfo["deeplink"] as? String, !link.isEmpty {
            pendingDeepLink = link
        }
    }
}
