import UIKit

/// Holds the keyboard's state. Typed text goes straight to the app being used
/// and is never saved. Only text typed in the Ask AI box is given to the AI.
@MainActor
final class KeyboardModel: ObservableObject {
    enum Tab: String, CaseIterable { case captions = "Captions", songs = "Songs", ask = "Ask AI" }
    enum Shift { case off, once, locked }

    weak var controller: UIInputViewController?

    @Published private(set) var suggestions: Suggestions?
    @Published private(set) var shift = Shift.off
    @Published private(set) var request = ""
    @Published private(set) var message: String?
    @Published private(set) var isWorking = false
    @Published var showsSymbols = false
    @Published var tab = Tab.captions {
        didSet { message = nil; updateShift() }
    }

    var hasFullAccess: Bool { controller?.hasFullAccess ?? false }
    var needsGlobe: Bool { controller?.needsInputModeSwitchKey ?? true }
    private var proxy: (any UITextDocumentProxy)? { controller?.textDocumentProxy }

    func refresh() {
        let latest = SuggestionStore.load()
        if latest?.updatedAt != suggestions?.updatedAt { suggestions = latest }
    }

    // MARK: Typing

    func type(_ text: String) {
        if tab == .ask { request += text } else { proxy?.insertText(text) }
        if showsSymbols, text == " " { showsSymbols = false }
        updateShift()
    }

    func delete() {
        if tab == .ask { _ = request.popLast() } else { proxy?.deleteBackward() }
        updateShift()
    }

    func pressReturn() {
        if tab == .ask { ask() } else { type("\n") }
    }

    func pressShift() {
        shift = switch shift {
        case .off: .once
        case .once: .locked
        case .locked: .off
        }
    }

    /// Capitalises the first letter of a sentence.
    func updateShift() {
        guard shift != .locked else { return }
        let before = tab == .ask ? request : proxy?.documentContextBeforeInput ?? ""
        let startsSentence = before.isEmpty || before.hasSuffix("\n")
            || [". ", "! ", "? "].contains { before.hasSuffix($0) }
        shift = startsSentence ? .once : .off
    }

    func nextKeyboard() { controller?.advanceToNextInputMode() }

    // MARK: Suggestions

    func insert(_ caption: String) {
        proxy?.insertText(caption)
        updateShift()
    }

    /// Fills Instagram's music search directly when it is open. Otherwise copies the song.
    func use(_ song: Song) {
        let text = "\(song.title) \(song.artist)"
        if proxy?.returnKeyType == .search || proxy?.keyboardType == .webSearch {
            proxy?.insertText(text)
        } else {
            UIPasteboard.general.string = text
            message = "Copied. Paste it in the Music sticker."
        }
    }

    func ask() {
        let wanted = request.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !wanted.isEmpty, !isWorking else { return }
        isWorking = true
        message = nil
        Task {
            defer { isWorking = false }
            do {
                let new = try await SuggestionEngine.rewrite(suggestions, request: wanted)
                SuggestionStore.save(new)
                suggestions = new
                request = ""
                tab = .captions
            } catch {
                message = error.localizedDescription
            }
        }
    }
}
