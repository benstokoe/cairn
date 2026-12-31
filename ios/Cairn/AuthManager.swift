import AuthenticationServices
import SwiftUI

@MainActor
final class AuthManager: ObservableObject {
    @Published var isAuthenticated: Bool
    @Published var signingIn = false
    @Published var authError: String?

    let store: DashboardStore
    private var webSession: ASWebAuthenticationSession?
    private let contextProvider = AuthPresentationContext()

    init(store: DashboardStore) {
        self.store = store
        self.isAuthenticated = !(KeychainStore.session ?? "").isEmpty
    }

    func signIn() {
        let base = APIClient().baseURL
        guard let url = URL(string: base + "/auth/login?app=1") else {
            authError = "That server URL is not valid."
            return
        }
        authError = nil
        signingIn = true
        let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "cairn") { [weak self] callbackURL, error in
            Task { @MainActor in
                self?.finish(callbackURL: callbackURL, error: error)
            }
        }
        session.presentationContextProvider = contextProvider
        session.prefersEphemeralWebBrowserSession = false
        webSession = session
        if !session.start() {
            signingIn = false
            authError = "Could not start GitHub sign-in."
        }
    }

    private func finish(callbackURL: URL?, error: Error?) {
        signingIn = false
        if let error {
            if let webError = error as? ASWebAuthenticationSessionError, webError.code == .canceledLogin {
                return
            }
            authError = error.localizedDescription
            return
        }
        guard let callbackURL else {
            authError = "Sign-in did not return a session."
            return
        }
        handle(callbackURL: callbackURL)
    }

    func handle(callbackURL: URL) {
        guard callbackURL.scheme == "cairn", callbackURL.host == "auth" else { return }
        let components = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false)
        guard let session = components?.queryItems?.first(where: { $0.name == "session" })?.value, !session.isEmpty else {
            authError = "Sign-in did not return a session."
            return
        }
        KeychainStore.write(KeychainStore.sessionAccount, value: session)
        isAuthenticated = true
        authError = nil
        Task { await store.load() }
    }

    func signOut() {
        store.clear()
        isAuthenticated = false
        authError = nil
        Task { @MainActor in
            await PushManager.shared.unregisterForSignOut()
            KeychainStore.delete(KeychainStore.sessionAccount)
        }
    }
}

final class AuthPresentationContext: NSObject, ASWebAuthenticationPresentationContextProviding {
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }
            .first { $0.isKeyWindow } ?? ASPresentationAnchor()
    }
}
