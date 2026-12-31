import SwiftUI
import WidgetKit

struct OpsPalette {
    let isDark: Bool

    init(_ scheme: ColorScheme) {
        isDark = scheme == .dark
    }

    var bg: Color { Color(hex: isDark ? 0x0B0C0E : 0xF4EFE6) }
    var glow: Color {
        isDark
            ? Color(hex: 0xFF6B35).opacity(0.10)
            : Color(hex: 0xC2410C).opacity(0.07)
    }
    var surface: Color { Color(hex: isDark ? 0x15171A : 0xFDFAF4) }
    var ink: Color { Color(hex: isDark ? 0xF4F0E9 : 0x16130F) }
    var body: Color { Color(hex: isDark ? 0xE3DED6 : 0x3A342C) }
    var muted: Color { Color(hex: isDark ? 0xA19C93 : 0x575046) }
    var faint: Color { Color(hex: isDark ? 0x9A958D : 0x6B655C) }
    var dim: Color { Color(hex: isDark ? 0x6F6B64 : 0x8B8478) }
    var accent: Color { Color(hex: isDark ? 0xFF6B35 : 0xC2410C) }
    var accentSoft: Color { Color(hex: isDark ? 0xFF8A54 : 0xC2410C) }
    var accentMark: Color { Color(hex: isDark ? 0xFF7A45 : 0xC2410C) }
    var accentInk: Color { Color(hex: isDark ? 0xFFB07C : 0xA6370A) }
    var onAccent: Color { Color(hex: isDark ? 0x160F0A : 0xFFF7F0) }
    var accentTint: Color { accent.opacity(isDark ? 0.16 : 0.11) }
    var accentTintSoft: Color { accent.opacity(isDark ? 0.10 : 0.07) }
    var line: Color {
        isDark ? Color.white.opacity(0.08) : Color(hex: 0x231C14).opacity(0.12)
    }
    var fill: Color {
        isDark ? Color.white.opacity(0.05) : Color(hex: 0x231C14).opacity(0.04)
    }
    var track: Color {
        isDark ? Color.white.opacity(0.09) : Color(hex: 0x231C14).opacity(0.10)
    }
}

struct CairnWidgetBackground: View {
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let palette = OpsPalette(colorScheme)
        ZStack {
            palette.bg
            RadialGradient(
                colors: [palette.glow, .clear],
                center: .topTrailing,
                startRadius: 0,
                endRadius: 230
            )
        }
    }
}

struct CairnBarsMark: View {
    let palette: OpsPalette

    var body: some View {
        VStack(spacing: 3) {
            RoundedRectangle(cornerRadius: 2, style: .continuous)
                .fill(palette.accentMark)
                .frame(width: 16, height: 4)
            RoundedRectangle(cornerRadius: 2, style: .continuous)
                .fill(palette.ink)
                .frame(width: 24, height: 4)
            RoundedRectangle(cornerRadius: 2, style: .continuous)
                .fill(palette.accentMark)
                .frame(width: 32, height: 4)
        }
        .frame(width: 32, height: 20, alignment: .center)
    }
}

struct CairnHeader: View {
    let palette: OpsPalette

    var body: some View {
        HStack(alignment: .center, spacing: 6) {
            CairnBarsMark(palette: palette)
            Spacer(minLength: 4)
            Text("CAIRN")
                .font(.system(size: 10, weight: .bold, design: .rounded))
                .tracking(1.4)
                .foregroundStyle(palette.faint)
                .lineLimit(1)
        }
    }
}

enum CairnPillStyle {
    case tint
    case solid
    case muted
}

struct CairnPill: View {
    let text: String
    var icon: String? = nil
    var style: CairnPillStyle = .tint
    let palette: OpsPalette

    var body: some View {
        HStack(spacing: 5) {
            if let icon {
                Image(systemName: icon)
                    .font(.system(size: 11, weight: .bold))
            }
            Text(text)
                .font(.system(size: 12, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .lineLimit(1)
        }
        .foregroundStyle(foreground)
        .padding(.horizontal, 9)
        .padding(.vertical, 6)
        .background(
            RoundedRectangle(cornerRadius: 9, style: .continuous)
                .fill(background)
        )
    }

    private var foreground: Color {
        switch style {
        case .tint: return palette.accentInk
        case .solid: return palette.onAccent
        case .muted: return palette.muted
        }
    }

    private var background: Color {
        switch style {
        case .tint: return palette.accentTint
        case .solid: return palette.accent
        case .muted: return palette.fill
        }
    }
}

struct CairnColdFace: View {
    enum Kind {
        case signIn
        case unreachable
    }

    let kind: Kind
    let palette: OpsPalette

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CairnHeader(palette: palette)
            Spacer(minLength: 6)
            switch kind {
            case .signIn:
                Text("Sign in")
                    .font(.system(size: 28, weight: .bold, design: .rounded))
                    .foregroundStyle(palette.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Text("Open Cairn to connect GitHub.")
                    .font(.system(size: 12, weight: .medium, design: .rounded))
                    .foregroundStyle(palette.muted)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            case .unreachable:
                Text("—")
                    .font(.system(size: 54, weight: .heavy, design: .rounded))
                    .foregroundStyle(palette.ink)
                Text("Can't reach the server.")
                    .font(.system(size: 12, weight: .medium, design: .rounded))
                    .foregroundStyle(palette.muted)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            Text("Tap to open Cairn")
                .font(.system(size: 10, weight: .semibold, design: .rounded))
                .foregroundStyle(palette.accentInk)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

enum WeekFormat {
    private static let letters = ["M", "T", "W", "T", "F", "S", "S"]

    static func letter(_ index: Int) -> String {
        letters.indices.contains(index) ? letters[index] : ""
    }
}

enum DayFormat {
    private static let parseFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "UTC")
        return formatter
    }()

    private static let shortFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateFormat = "EEE d MMM"
        formatter.locale = Locale(identifier: "en_GB")
        formatter.timeZone = TimeZone(identifier: "UTC")
        return formatter
    }()

    static func short(_ day: String) -> String {
        guard let date = parseFormatter.date(from: day) else { return day }
        return shortFormatter.string(from: date)
    }

    static func time(_ iso: String?) -> String? {
        guard let iso, !iso.isEmpty else { return nil }
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        guard let date = fractional.date(from: iso) ?? plain.date(from: iso) else { return nil }
        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm"
        formatter.locale = Locale(identifier: "en_GB")
        return formatter.string(from: date)
    }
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
