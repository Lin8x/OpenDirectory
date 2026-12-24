import SwiftUI

/// One color per section, for the icon tiles. The numbers mirror
/// design/icons/sections.json; ./scripts/lint.sh checks they still match.
enum AppSection {
    case overview, directory, endpoints, policy, monitoring, administration

    private var rgb: UInt32 {
        switch self {
        case .overview: return 0x0A84FF
        case .directory: return 0x2F7BF6
        case .endpoints: return 0x5E5CE6
        case .policy: return 0x24A148
        case .monitoring: return 0xA550DC
        case .administration: return 0x76767E
        }
    }

    var color: Color {
        Color(red: Double(rgb >> 16 & 0xFF) / 255, green: Double(rgb >> 8 & 0xFF) / 255, blue: Double(rgb & 0xFF) / 255)
    }
}

/// Lighter at the top, like light falling on it from above.
private let topLight = LinearGradient(colors: [.white.opacity(0.32), .clear], startPoint: .top, endPoint: .bottom)

/// A white glyph on a small tile in the section's color. Bottom tabs and toolbar icons stay flat.
struct Tile: View {
    let symbol: String
    let section: AppSection
    var size: CGFloat = 28

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: size * 0.28, style: .continuous)
        Image(systemName: symbol)
            .font(.system(size: size * 0.5, weight: .medium))
            .foregroundColor(.white)
            .frame(width: size, height: size)
            .background(topLight, in: shape)
            .background(section.color, in: shape)
            .shadow(color: .black.opacity(0.2), radius: size * 0.04, y: size * 0.03)
            .accessibilityHidden(true)
    }
}

/// A person's initials on a round background in a color taken from their name.
struct Avatar: View {
    let name: String
    var size: CGFloat = 34

    var body: some View {
        let hue = Double(name.unicodeScalars.reduce(0) { $0 + Int($1.value) } % 360) / 360
        let letters = name.split(separator: " ").prefix(2).compactMap { $0.first }.map { String($0).uppercased() }.joined()
        Text(letters.isEmpty ? "?" : letters)
            .font(.system(size: size * 0.4, weight: .semibold))
            .foregroundColor(.white)
            .frame(width: size, height: size)
            .background(topLight, in: Circle())
            .background(Color(hue: hue, saturation: 0.68, brightness: 0.74), in: Circle())
            .accessibilityHidden(true)
    }
}

/// Nothing to show: a large tile in the section's color, a title and what to do next.
struct EmptyState: View {
    let symbol: String
    let section: AppSection
    let title: String
    let message: String

    var body: some View {
        VStack(spacing: 6) {
            Tile(symbol: symbol, section: section, size: 56).padding(.bottom, 6)
            Text(title).font(.headline)
            Text(message).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .allowsHitTesting(false)
    }
}
