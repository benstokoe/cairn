import SwiftUI

struct LoginView: View {
    @ObservedObject var auth: AuthManager
    @ObservedObject var store: DashboardStore
    @State private var showSettings = false

    var body: some View {
        ZStack {
            OpsBackground()
            ScrollView {
                VStack(spacing: 18) {
                    HStack {
                        Spacer()
                        Button {
                            showSettings = true
                        } label: {
                            Image(systemName: "gearshape.fill")
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(Ops.muted)
                                .frame(width: 38, height: 38)
                                .background(Circle().fill(Ops.inset))
                                .overlay(Circle().stroke(Color.white.opacity(0.07), lineWidth: 1))
                        }
                        .buttonStyle(.opsPress)
                        .accessibilityLabel("Settings")
                    }

                    VStack(alignment: .leading, spacing: 14) {
                        Image("CairnMark")
                            .resizable()
                            .frame(width: 64, height: 64)
                            .clipShape(RoundedRectangle(cornerRadius: 17, style: .continuous))
                        Text("Sign in to Cairn")
                            .font(.custom("Sora-Bold", size: 28))
                            .foregroundStyle(Ops.bright)
                        Text("Cairn reads the pull requests you merged on GitHub and turns them into a calm view of what you shipped.")
                            .font(.system(size: 15, weight: .medium, design: .rounded))
                            .foregroundStyle(Ops.body)
                            .fixedSize(horizontal: false, vertical: true)

                        if store.unauthorized || auth.authError != nil {
                            Text(auth.authError ?? "Your session expired. Sign in with GitHub again.")
                                .font(.system(size: 13, weight: .medium, design: .rounded))
                                .foregroundStyle(Ops.orangeWarm)
                                .fixedSize(horizontal: false, vertical: true)
                        }

                        Button {
                            auth.signIn()
                        } label: {
                            HStack(spacing: 8) {
                                if auth.signingIn {
                                    ProgressView().tint(Color(hex: 0x1B100A))
                                }
                                Text(auth.signingIn ? "Signing in…" : "Sign in with GitHub")
                                    .font(.system(size: 15, weight: .semibold, design: .rounded))
                                    .foregroundStyle(Color(hex: 0x1B100A))
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Ops.orange))
                        }
                        .buttonStyle(.opsPress)
                        .disabled(auth.signingIn)

                        Text("Single-user, read-only. The GitHub token stays on your server; the app keeps only the signed session.")
                            .font(.system(size: 12, weight: .medium, design: .rounded))
                            .foregroundStyle(Ops.faint)
                            .fixedSize(horizontal: false, vertical: true)
                        Text("Server: \(store.baseURL)")
                            .font(.system(size: 11, weight: .medium, design: .rounded))
                            .foregroundStyle(Ops.dim)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .opsCard(padding: 20)
                }
                .padding(.horizontal, 18)
                .padding(.top, 22)
            }
        }
        .sheet(isPresented: $showSettings) {
            SettingsSheet(store: store, auth: auth)
        }
        .onAppear { store.reloadBaseURL() }
    }
}
