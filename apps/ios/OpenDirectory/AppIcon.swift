import SwiftUI
import UIKit

/// The App icon setting. Each version is an icon set in Assets.xcassets,
/// exported by scripts/icons.sh. iOS does the switching and shows its own
/// message when it's done.
struct AppIconSection: View {
    static let names = ["Default", "Dark", "Light", "Minimal", "Teal", "Forest", "Sunset", "Grape"]
    @State private var current = "Default"
    @State private var error: String?

    var body: some View {
        if UIApplication.shared.supportsAlternateIcons {
            Section {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 4), spacing: 8) {
                    ForEach(Self.names, id: \.self) { name in
                        Button { choose(name) } label: {
                            VStack(spacing: 6) {
                                Image("IconPreview-\(name)").resizable().frame(width: 54, height: 54)
                                Text(name).font(.caption).foregroundStyle(.primary)
                            }
                            .padding(.vertical, 8).frame(maxWidth: .infinity)
                            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.accentColor, lineWidth: name == current ? 2 : 0))
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(name == current ? .isSelected : [])
                    }
                }
                if let error { Text(error).font(.footnote).foregroundStyle(.red) }
            } header: {
                Text("App icon")
            } footer: {
                Text("Changes the Home Screen icon. iOS shows a short message to confirm it.")
            }
            .onAppear { current = Self.active }
        }
    }

    private static var active: String {
        UIApplication.shared.alternateIconName?.replacingOccurrences(of: "AppIcon-", with: "") ?? "Default"
    }

    private func choose(_ name: String) {
        guard name != Self.active else { return }
        UIApplication.shared.setAlternateIconName(name == "Default" ? nil : "AppIcon-\(name)") { e in
            Task { @MainActor in
                error = e?.localizedDescription
                current = Self.active
            }
        }
    }
}
