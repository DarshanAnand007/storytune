import AppIntents
import Foundation

enum CaptionStyle: String, AppEnum, Codable, CaseIterable, Identifiable {
    case friendly, funny, short, poetic

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Caption Style"
    static let caseDisplayRepresentations: [CaptionStyle: DisplayRepresentation] = [
        .friendly: "Friendly",
        .funny: "Funny",
        .short: "Short",
        .poetic: "Poetic",
    ]

    var id: Self { self }
    var name: String { rawValue.capitalized }

    var guidance: String {
        switch self {
        case .friendly: "warm and friendly"
        case .funny: "playful and funny"
        case .short: "very short, two to four words"
        case .poetic: "gentle and poetic"
        }
    }
}

struct Song: Codable, Hashable, Identifiable, Sendable {
    let title: String
    let artist: String
    let link: URL?
    var id: String { "\(title)|\(artist)" }
}

struct Suggestions: Codable, Sendable {
    let captions: [String]
    let songs: [Song]
    /// False when Apple Intelligence was not available and simple captions were used.
    let usedAI: Bool
    let photo: PhotoDetails?
    var updatedAt = Date()
    var copiedCaption: String?
}

/// Keeps only the latest suggestions, on this device. The app, card and keyboard share them.
enum SuggestionStore {
    static let key = "latestSuggestions"
    /// Must match the App Group in both files in the Config folder.
    static let appGroup = "group.com.yourname.storysuggest"
    static var defaults: UserDefaults { UserDefaults(suiteName: appGroup) ?? .standard }

    static func save(_ suggestions: Suggestions) {
        defaults.set(try? JSONEncoder().encode(suggestions), forKey: key)
    }

    static func load() -> Suggestions? {
        defaults.data(forKey: key)
            .flatMap { try? JSONDecoder().decode(Suggestions.self, from: $0) }
    }

    static func markCopied(_ caption: String) {
        guard var latest = load() else { return }
        latest.copiedCaption = caption
        save(latest)
    }
}
