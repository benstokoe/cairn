import SwiftUI

struct SettingsSheet: View {
    @ObservedObject var store: DashboardStore
    var auth: AuthManager? = nil
    @Environment(\.dismiss) private var dismiss
    @State private var draft: String = ""

    var body: some View {
        ZStack {
            OpsBackground()
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    Text("Settings")
                        .font(.system(size: 22, weight: .bold, design: .rounded))
                        .foregroundStyle(Ops.bright)
                    Spacer()
                    Button {
                        dismiss()
                    } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 12, weight: .bold))
                            .foregroundStyle(Ops.muted)
                            .frame(width: 32, height: 32)
                            .background(Circle().fill(Ops.inset))
                    }
                    .buttonStyle(.plain)
                }
                VStack(alignment: .leading, spacing: 8) {
                    Text("Server URL")
                        .font(.system(size: 12, weight: .semibold, design: .rounded))
                        .foregroundStyle(Ops.faint)
                    TextField("http://127.0.0.1:5173", text: $draft)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                        .font(.system(size: 15, weight: .medium, design: .monospaced))
                        .foregroundStyle(Ops.bright)
                        .padding(12)
                        .background(
                            RoundedRectangle(cornerRadius: 14, style: .continuous)
                                .fill(Color.white.opacity(0.05))
                        )
                        .overlay(
                            RoundedRectangle(cornerRadius: 14, style: .continuous)
                                .stroke(Ops.cardBorder, lineWidth: 1)
                        )
                    Text("Point Cairn at the site's dev server. Default is http://127.0.0.1:5173 for the simulator.")
                        .font(.system(size: 12, weight: .medium, design: .rounded))
                        .foregroundStyle(Ops.faint)
                }
                Button {
                    store.setBaseURL(draft)
                    Task { await store.load() }
                    dismiss()
                } label: {
                    Text("Save")
                        .font(.system(size: 15, weight: .semibold, design: .rounded))
                        .foregroundStyle(Color(hex: 0x1B100A))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 13)
                        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Ops.orange))
                }
                .buttonStyle(.plain)
                if let auth, auth.isAuthenticated {
                    Button {
                        auth.signOut()
                        dismiss()
                    } label: {
                        Text("Sign out")
                            .font(.system(size: 15, weight: .semibold, design: .rounded))
                            .foregroundStyle(Ops.orangeWarm)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 13)
                            .background(
                                RoundedRectangle(cornerRadius: 14, style: .continuous)
                                    .fill(Color.white.opacity(0.05))
                            )
                            .overlay(
                                RoundedRectangle(cornerRadius: 14, style: .continuous)
                                    .stroke(Ops.cardBorder, lineWidth: 1)
                            )
                    }
                    .buttonStyle(.plain)
                }
                Spacer()
            }
            .padding(20)
            .padding(.top, 8)
        }
        .presentationDetents([.medium])
        .presentationBackground(Ops.bg)
        .onAppear { draft = store.baseURL }
    }
}
