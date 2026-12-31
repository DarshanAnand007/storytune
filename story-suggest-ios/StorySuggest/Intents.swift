import AppIntents
import UIKit
import UniformTypeIdentifiers

/// The action people add to a shortcut, after "Take Screenshot".
struct SuggestForPhotoIntent: AppIntent {
    static let title: LocalizedStringResource = "Suggest Caption and Song"
    static let description = IntentDescription("Looks at a photo and suggests captions and songs.")

    @Parameter(title: "Photo", supportedContentTypes: [.image])
    var photo: IntentFile

    @Parameter(title: "Style", default: .friendly)
    var style: CaptionStyle

    static var parameterSummary: some ParameterSummary {
        Summary("Suggest a \(\.$style) caption and song for \(\.$photo)")
    }

    /// Returns the first caption too, so a shortcut can pass it to "Copy to Clipboard".
    func perform() async throws -> some IntentResult & ReturnsValue<String> & ShowsSnippetIntent {
        let suggestions = try await SuggestionEngine.suggest(for: photo.data, style: style)
        SuggestionStore.save(suggestions)
        return .result(value: suggestions.captions.first ?? "", snippetIntent: SuggestionsCardIntent())
    }
}

/// Draws the card. The system runs this again after each button tap.
struct SuggestionsCardIntent: SnippetIntent {
    static let title: LocalizedStringResource = "Show Suggestions"
    static let isDiscoverable = false

    func perform() async throws -> some IntentResult & ShowsSnippetView {
        .result(view: SuggestionsCard(suggestions: SuggestionStore.load()))
    }
}

struct CopyCaptionIntent: AppIntent {
    static let title: LocalizedStringResource = "Copy Caption"
    static let isDiscoverable = false

    @Parameter(title: "Caption")
    var caption: String

    init() {}
    init(caption: String) { self.caption = caption }

    @MainActor
    func perform() async throws -> some IntentResult {
        UIPasteboard.general.string = caption
        SuggestionStore.markCopied(caption)
        return .result()
    }
}
