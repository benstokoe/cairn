import SwiftUI
import UIKit

@main
struct CairnApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var store: DashboardStore
    @StateObject private var auth: AuthManager

    init() {
#if DEBUG
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: "-session"), i + 1 < args.count {
            KeychainStore.write(KeychainStore.sessionAccount, value: args[i + 1])
        }
        if let i = args.firstIndex(of: "-baseURL"), i + 1 < args.count {
            KeychainStore.write(KeychainStore.baseURLAccount, value: args[i + 1])
        }
#endif
        let store = DashboardStore()
        _store = StateObject(wrappedValue: store)
        _auth = StateObject(wrappedValue: AuthManager(store: store))
        CairnApp.configureChrome()
    }

    private static func configureChrome() {
        let appearance = UITabBarAppearance()
        appearance.configureWithOpaqueBackground()
        appearance.backgroundColor = UIColor(red: 0x0F / 255, green: 0x11 / 255, blue: 0x13 / 255, alpha: 1)
        appearance.shadowColor = UIColor.white.withAlphaComponent(0.06)
        let item = UITabBarItemAppearance()
        item.normal.iconColor = UIColor(red: 0x8A / 255, green: 0x86 / 255, blue: 0x7F / 255, alpha: 1)
        item.normal.titleTextAttributes = [
            .foregroundColor: UIColor(red: 0x8A / 255, green: 0x86 / 255, blue: 0x7F / 255, alpha: 1),
            .font: UIFont.systemFont(ofSize: 11, weight: .semibold),
        ]
        item.selected.iconColor = UIColor(red: 0xFF / 255, green: 0x6B / 255, blue: 0x35 / 255, alpha: 1)
        item.selected.titleTextAttributes = [
            .foregroundColor: UIColor(red: 0xFF / 255, green: 0x6B / 255, blue: 0x35 / 255, alpha: 1),
            .font: UIFont.systemFont(ofSize: 11, weight: .semibold),
        ]
        appearance.stackedLayoutAppearance = item
        appearance.inlineLayoutAppearance = item
        appearance.compactInlineLayoutAppearance = item
        UITabBar.appearance().standardAppearance = appearance
        UITabBar.appearance().scrollEdgeAppearance = appearance
        let nav = UINavigationBarAppearance()
        nav.configureWithOpaqueBackground()
        nav.backgroundColor = UIColor(red: 0x0B / 255, green: 0x0C / 255, blue: 0x0E / 255, alpha: 1)
        nav.titleTextAttributes = [.foregroundColor: UIColor.white]
        UINavigationBar.appearance().standardAppearance = nav
        UINavigationBar.appearance().scrollEdgeAppearance = nav
    }

    var body: some Scene {
        WindowGroup {
            RootView(store: store, auth: auth)
                .preferredColorScheme(.dark)
        }
    }
}

struct RootView: View {
    @ObservedObject var store: DashboardStore
    @ObservedObject var auth: AuthManager
    @StateObject private var router = AppRouter()
    @StateObject private var push = PushManager.shared

    var body: some View {
        Group {
            if auth.isAuthenticated && !store.unauthorized {
                TabView(selection: $router.tab) {
                    TodayView(store: store, auth: auth, openSettings: { router.sheet = .settings })
                        .tabItem { Label("Today", systemImage: "house.fill") }
                        .tag(0)
                    HistoryView(store: store, auth: auth, openSettings: { router.sheet = .settings })
                        .tabItem { Label("History", systemImage: "chart.bar.fill") }
                        .tag(1)
                }
                .tint(Ops.orange)
            } else {
                LoginView(auth: auth, store: store)
            }
        }
        .sheet(item: $router.sheet) { sheet in
            switch sheet {
            case .settings:
                SettingsSheet(store: store, auth: auth, push: push)
            case .records:
                RecordsView()
            case .milestones:
                MilestonesView()
            }
        }
        .task(id: auth.isAuthenticated) {
            if auth.isAuthenticated {
                await store.refreshIfNeeded()
                await push.syncRegistration()
                consumePendingDeepLink()
            } else {
                router.sheet = nil
            }
        }
        .task {
            await push.syncOnLaunch()
            consumePendingDeepLink()
        }
        .onOpenURL { url in
            auth.handle(callbackURL: url)
            if auth.isAuthenticated {
                _ = router.open(url)
            }
        }
        .onChange(of: push.pendingDeepLink) { _, _ in
            consumePendingDeepLink()
        }
        .onAppear {
            let args = ProcessInfo.processInfo.arguments
            if let idx = args.firstIndex(of: "-tab"), idx + 1 < args.count, args[idx + 1] == "history" {
                router.tab = 1
            }
            if let idx = args.firstIndex(of: "-open"), idx + 1 < args.count {
                router.open(named: args[idx + 1])
            }
            consumePendingDeepLink()
        }
    }

    private func consumePendingDeepLink() {
        guard auth.isAuthenticated, let link = push.pendingDeepLink, !link.isEmpty else { return }
        router.open(deepLink: link)
        push.pendingDeepLink = nil
    }
}
