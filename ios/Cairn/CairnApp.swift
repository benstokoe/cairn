import SwiftUI
import UIKit

@main
struct CairnApp: App {
    @StateObject private var store: DashboardStore
    @StateObject private var auth: AuthManager
    @State private var tab: Int = 0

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
            RootView(store: store, auth: auth, tab: $tab)
                .preferredColorScheme(.dark)
                .onOpenURL { url in
                    auth.handle(callbackURL: url)
                }
                .onAppear {
                    let args = ProcessInfo.processInfo.arguments
                    if let idx = args.firstIndex(of: "-tab"), idx + 1 < args.count, args[idx + 1] == "history" {
                        tab = 1
                    }
                }
        }
    }
}

struct RootView: View {
    @ObservedObject var store: DashboardStore
    @ObservedObject var auth: AuthManager
    @Binding var tab: Int

    var body: some View {
        Group {
            if auth.isAuthenticated && !store.unauthorized {
                TabView(selection: $tab) {
                    TodayView(store: store, auth: auth)
                        .tabItem { Label("Today", systemImage: "house.fill") }
                        .tag(0)
                    HistoryView(store: store, auth: auth)
                        .tabItem { Label("History", systemImage: "chart.bar.fill") }
                        .tag(1)
                }
                .tint(Ops.orange)
            } else {
                LoginView(auth: auth, store: store)
            }
        }
        .task(id: auth.isAuthenticated) {
            if auth.isAuthenticated {
                await store.refreshIfNeeded()
            }
        }
    }
}
