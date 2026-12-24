import SwiftUI
import UIKit

@main
struct CairnApp: App {
    @StateObject private var store = DashboardStore()
    @State private var tab: Int = 0

    init() {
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
            RootView(store: store, tab: $tab)
                .preferredColorScheme(.dark)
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
    @Binding var tab: Int

    var body: some View {
        TabView(selection: $tab) {
            TodayView(store: store)
                .tabItem { Label("Today", systemImage: "house.fill") }
                .tag(0)
            HistoryView(store: store)
                .tabItem { Label("History", systemImage: "chart.bar.fill") }
                .tag(1)
        }
        .tint(Ops.orange)
    }
}
