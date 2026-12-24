import SwiftUI

/// Adaptive layout: the app picks its layout from the space its window
/// actually has (width and height in points), never from the device type.
/// An iPhone, an iPad in Split View or Slide Over, Stage Manager windows and
/// an iPad in either orientation all follow the same rules.
///
/// The numbers mirror apps/window-shapes.json, the one place they are named
/// for every OpenDirectory app; ./scripts/test.sh checks they still match.
enum WindowShape: String {
    case narrow, medium, wide
    case veryWide = "very-wide"
    case shortWide = "short-wide"
    case veryShort = "very-short"

    // apps/window-shapes.json: width
    static let widthCompact: CGFloat = 600
    static let widthExpanded: CGFloat = 840
    static let widthLarge: CGFloat = 1200
    static let widthExtraLarge: CGFloat = 1600
    // apps/window-shapes.json: height
    static let heightVeryShort: CGFloat = 360
    static let heightShort: CGFloat = 480
    // apps/window-shapes.json: tall
    static let tallMaxAspect: CGFloat = 0.62
    static let tallMaxWidth: CGFloat = 840
    // apps/window-shapes.json: readableWidth
    static let readableWidth: CGFloat = 1280
    static let readableWidthVeryWide: CGFloat = 1560

    init(width: CGFloat, height: CGFloat) {
        if height < Self.heightVeryShort { self = .veryShort }
        else if height < Self.heightShort { self = .shortWide }
        else if width < Self.widthCompact || (height > 0 && width / height <= Self.tallMaxAspect && width < Self.tallMaxWidth) { self = .narrow }
        else if width < Self.widthExpanded { self = .medium }
        else if width < Self.widthExtraLarge { self = .wide }
        else { self = .veryWide }
    }

    enum Nav { case bottom, rail, sidebar }

    /// Bottom tabs in the phone layout, a rail on medium and short windows, a sidebar on wide ones.
    var nav: Nav {
        switch self {
        case .narrow: return .bottom
        case .wide, .veryWide: return .sidebar
        default: return .rail
        }
    }

    var isShort: Bool { self == .shortWide || self == .veryShort }
    var readableWidth: CGFloat { self == .veryWide ? Self.readableWidthVeryWide : Self.readableWidth }
}

private struct WindowShapeKey: EnvironmentKey { static let defaultValue = WindowShape.narrow }
extension EnvironmentValues {
    var windowShape: WindowShape {
        get { self[WindowShapeKey.self] }
        set { self[WindowShapeKey.self] = newValue }
    }
}

/// The app's destinations. Every layout shows all of them.
enum Destination: String, CaseIterable, Identifiable, Hashable {
    case overview, users, devices, audit, about
    var id: String { rawValue }
    var title: String {
        switch self {
        case .overview: return "Overview"
        case .users: return "Users"
        case .devices: return "Devices"
        case .audit: return "Audit log"
        case .about: return "About and updates"
        }
    }
    var short: String {
        switch self {
        case .audit: return "Audit"
        case .about: return "About"
        default: return title
        }
    }
    var symbol: String {
        switch self {
        case .overview: return "square.grid.2x2"
        case .users: return "person.2"
        case .devices: return "desktopcomputer"
        case .audit: return "list.bullet.rectangle"
        case .about: return "info.circle"
        }
    }
    var section: AppSection {
        switch self {
        case .overview: return .overview
        case .users: return .directory
        case .devices: return .endpoints
        case .audit: return .monitoring
        case .about: return .administration
        }
    }
}

/// What the person is looking at and typing, kept outside the views so it
/// survives a layout change (rotating, resizing, Split View).
final class Browse: ObservableObject {
    @Published var selection: Destination = .overview
    @Published var userQuery = ""
    @Published var deviceQuery = ""
    @Published var auditQuery = ""
}

/// Picks the layout from the window's size and updates live as it changes.
struct AdaptiveFrame<Screen: View>: View {
    @ObservedObject var browse: Browse
    let screen: (Destination) -> Screen
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    init(browse: Browse, @ViewBuilder screen: @escaping (Destination) -> Screen) {
        self.browse = browse
        self.screen = screen
    }

    var body: some View {
        GeometryReader { geo in
            let shape = WindowShape(width: geo.size.width, height: geo.size.height)
            Group {
                switch shape.nav {
                case .bottom: tabs
                case .rail, .sidebar: side(shape)
                }
            }
            .environment(\.windowShape, shape)
            .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: shape)
        }
        // The keyboard must not count as lost height, or typing would flip the layout.
        .ignoresSafeArea(.keyboard)
    }

    private var tabs: some View {
        TabView(selection: $browse.selection) {
            ForEach(Destination.allCases) { d in
                NavigationStack { page(d) }
                    .tabItem { Label(d.short, systemImage: d.symbol) }
                    .tag(d)
            }
        }
    }

    private func side(_ shape: WindowShape) -> some View {
        let rail = shape.nav == .rail
        return HStack(spacing: 0) {
            ScrollView {
                VStack(alignment: rail ? .center : .leading, spacing: rail ? 4 : 2) {
                    if !rail {
                        Text("OpenDirectory").font(.footnote.weight(.semibold)).foregroundStyle(.secondary).padding(.horizontal, 12).padding(.bottom, 6)
                    }
                    ForEach(Destination.allCases) { d in
                        Button { browse.selection = d } label: {
                            if rail {
                                VStack(spacing: 2) {
                                    Tile(symbol: d.symbol, section: d.section, size: 26)
                                    if !shape.isShort { Text(d.short).font(.caption2) }
                                }
                                .frame(width: 64, height: shape.isShort ? 40 : 52)
                            } else {
                                Label { Text(d.title) } icon: { Tile(symbol: d.symbol, section: d.section, size: 24) }.frame(maxWidth: .infinity, minHeight: 36, alignment: .leading).padding(.horizontal, 12)
                            }
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(browse.selection == d ? Color.accentColor : Color.primary)
                        .background(browse.selection == d ? Color.secondary.opacity(0.15) : Color.clear, in: RoundedRectangle(cornerRadius: 10))
                        .accessibilityLabel(d.title)
                        .accessibilityAddTraits(browse.selection == d ? .isSelected : [])
                    }
                }
                .padding(.vertical, shape.isShort ? 4 : 12)
                .padding(.horizontal, 8)
            }
            .frame(width: rail ? (shape.isShort ? 76 : 84) : 240)
            .background(.bar)
            Divider()
            NavigationStack { page(browse.selection) }
                .id(browse.selection)
        }
    }

    /// One screen, kept at a readable width on wide windows, with a compact title on short ones.
    private func page(_ d: Destination) -> some View {
        screen(d).modifier(Readable())
    }
}

/// Wide windows keep content at a readable width; short windows get inline
/// navigation titles so the content keeps the height.
private struct Readable: ViewModifier {
    @Environment(\.windowShape) private var shape
    func body(content: Content) -> some View {
        content
            .frame(maxWidth: shape.readableWidth)
            .frame(maxWidth: .infinity)
            .navigationBarTitleDisplayMode(shape.isShort ? .inline : .automatic)
    }
}
