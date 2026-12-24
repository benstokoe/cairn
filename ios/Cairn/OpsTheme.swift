import SwiftUI

enum Ops {
    static let bg = Color(hex: 0x0B0C0E)
    static let rail = Color(hex: 0x0F1113)
    static let card = Color(hex: 0x15171A)
    static let inset = Color(hex: 0x1B1E22)
    static let cardBorder = Color.white.opacity(0.07)
    static let hairline = Color.white.opacity(0.07)
    static let text = Color(hex: 0xF2EEE8)
    static let bright = Color(hex: 0xF4F0E9)
    static let body = Color(hex: 0xE3DED6)
    static let muted = Color(hex: 0xA19C93)
    static let faint = Color(hex: 0x9A958D)
    static let dim = Color(hex: 0x6F6B64)
    static let orange = Color(hex: 0xFF6B35)
    static let orangeLight = Color(hex: 0xFF8A54)
    static let orangeWarm = Color(hex: 0xFFB07C)

    static let heat: [Color] = [
        Color.white.opacity(0.06),
        orangeLight.opacity(0.28),
        orangeLight.opacity(0.48),
        orangeLight.opacity(0.72),
        orangeLight,
    ]

    static let tileRadius: CGFloat = 22
    static let innerRadius: CGFloat = 16
}

extension Color {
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

struct OpsBackground: View {
    var body: some View {
        ZStack {
            Ops.bg
            RadialGradient(
                colors: [Ops.orange.opacity(0.08), .clear],
                center: .topTrailing,
                startRadius: 0,
                endRadius: 460
            )
        }
        .ignoresSafeArea()
    }
}

struct OpsCard: ViewModifier {
    var padding: CGFloat = 18

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .background(
                RoundedRectangle(cornerRadius: Ops.tileRadius, style: .continuous)
                    .fill(Ops.card)
            )
            .overlay(
                RoundedRectangle(cornerRadius: Ops.tileRadius, style: .continuous)
                    .stroke(Ops.cardBorder, lineWidth: 1)
            )
    }
}

extension View {
    func opsCard(padding: CGFloat = 18) -> some View {
        modifier(OpsCard(padding: padding))
    }
}

struct CardHead: View {
    let title: String
    let subtitle: String

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
                .font(.system(size: 17, weight: .semibold, design: .rounded))
                .foregroundStyle(Ops.bright)
            Spacer()
            Text(subtitle)
                .font(.system(size: 12, weight: .medium, design: .rounded))
                .foregroundStyle(Ops.faint)
        }
    }
}

struct ShareBar: View {
    let fraction: CGFloat
    var width: CGFloat = 64
    var full: Bool = false

    var body: some View {
        ZStack(alignment: .leading) {
            Capsule().fill(Color.white.opacity(0.07))
            Capsule()
                .fill(LinearGradient(colors: [Ops.orange, Ops.orangeWarm], startPoint: .leading, endPoint: .trailing))
                .frame(width: max(0, min(1, full ? 1 : fraction)) * width)
        }
        .frame(width: width, height: 5)
    }
}
