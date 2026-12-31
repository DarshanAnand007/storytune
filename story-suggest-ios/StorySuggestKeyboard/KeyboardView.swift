import SwiftUI

struct KeyboardView: View {
    static let height: CGFloat = 318
    @ObservedObject var model: KeyboardModel

    private static let letters = ["qwertyuiop", "asdfghjkl", "zxcvbnm"].map { $0.map(String.init) }
    private static let symbols = ["1234567890", "-/:;()&@\"", ".,?!'#%"].map { $0.map(String.init) }

    var body: some View {
        VStack(spacing: 8) {
            Picker("Show", selection: $model.tab) {
                ForEach(KeyboardModel.Tab.allCases, id: \.self) { Text($0.rawValue).tag($0) }
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 6)

            strip.frame(height: 44)
            keys
        }
        .padding(.vertical, 6)
        .task {
            // Picks up new suggestions while the keyboard stays open.
            while !Task.isCancelled {
                model.refresh()
                try? await Task.sleep(for: .seconds(1))
            }
        }
    }

    // MARK: Suggestions

    @ViewBuilder private var strip: some View {
        if !model.hasFullAccess {
            note("Turn on Allow Full Access in Settings to see suggestions.")
        } else if model.isWorking {
            HStack { ProgressView(); note("Thinking…") }
        } else if let message = model.message {
            note(message).onTapGesture { model.tab = model.tab }
        } else {
            switch model.tab {
            case .captions: chips(model.suggestions?.captions ?? [], label: { $0 }, action: model.insert)
            case .songs: chips(model.suggestions?.songs ?? [], label: { "\($0.title) – \($0.artist)" }, action: model.use)
            case .ask: askBox
            }
        }
    }

    @ViewBuilder
    private func chips<Item: Hashable>(
        _ items: [Item],
        label: @escaping (Item) -> String,
        action: @escaping (Item) -> Void
    ) -> some View {
        if items.isEmpty {
            note("Press your Action Button on a photo, or use Ask AI.")
        } else {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(items, id: \.self) { item in
                        Button(label(item)) { action(item) }.buttonStyle(.bordered).lineLimit(1)
                    }
                }
                .padding(.horizontal, 6)
            }
        }
    }

    private var askBox: some View {
        HStack {
            Text(model.request.isEmpty ? "Try: make it funnier" : model.request)
                .foregroundStyle(model.request.isEmpty ? .secondary : .primary)
                .lineLimit(1)
                .truncationMode(.head)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button("Go", action: model.ask).buttonStyle(.borderedProminent).disabled(model.request.isEmpty)
        }
        .padding(.leading, 12)
        .padding(.trailing, 6)
    }

    private func note(_ text: String) -> some View {
        Text(text).font(.footnote).foregroundStyle(.secondary).lineLimit(2).padding(.horizontal, 10)
    }

    // MARK: Keys

    private var keys: some View {
        let rows = model.showsSymbols ? Self.symbols : Self.letters
        return VStack(spacing: 8) {
            row(rows[0])
            row(rows[1]).padding(.horizontal, 16)
            HStack(spacing: 5) {
                if !model.showsSymbols {
                    key(icon: shiftIcon, name: "Shift", action: model.pressShift).frame(width: 44)
                }
                row(rows[2])
                key(icon: "delete.left", name: "Delete", action: model.delete)
                    .buttonRepeatBehavior(.enabled)
                    .frame(width: 44)
            }
            HStack(spacing: 5) {
                key(model.showsSymbols ? "ABC" : "123") { model.showsSymbols.toggle() }.frame(width: 50)
                if model.needsGlobe {
                    key(icon: "globe", name: "Next keyboard", action: model.nextKeyboard).frame(width: 44)
                }
                key("space") { model.type(" ") }
                key(model.tab == .ask ? "go" : "return", action: model.pressReturn).frame(width: 80)
            }
        }
        .padding(.horizontal, 4)
    }

    private var shiftIcon: String {
        switch model.shift {
        case .off: "shift"
        case .once: "shift.fill"
        case .locked: "capslock.fill"
        }
    }

    private func row(_ characters: [String]) -> some View {
        HStack(spacing: 5) {
            ForEach(characters, id: \.self) { character in
                let text = model.shift == .off ? character : character.uppercased()
                key(text) { model.type(text) }
            }
        }
    }

    private func key(_ text: String, action: @escaping () -> Void) -> some View {
        Button(action: action) { Text(text).font(text.count == 1 ? .title3 : .callout) }
            .buttonStyle(KeyStyle())
    }

    private func key(icon: String, name: String, action: @escaping () -> Void) -> some View {
        Button(action: action) { Image(systemName: icon) }
            .buttonStyle(KeyStyle())
            .accessibilityLabel(name)
    }
}

private struct KeyStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .frame(maxWidth: .infinity)
            .frame(height: 42)
            .background(Color(uiColor: .secondarySystemGroupedBackground), in: .rect(cornerRadius: 6))
            .contentShape(.rect)
            .opacity(configuration.isPressed ? 0.5 : 1)
    }
}
