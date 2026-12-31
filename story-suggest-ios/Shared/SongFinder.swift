import Foundation

/// Checks songs against Apple's free iTunes Search API, so invented songs are not shown.
/// Only song names or mood words are sent. The photo never is.
enum SongFinder {
    private struct Response: Decodable { let results: [Track] }
    private struct Track: Decodable {
        let trackName: String
        let artistName: String
        let trackViewUrl: URL?
        var song: Song { Song(title: trackName, artist: artistName, link: trackViewUrl) }
    }

    static func find(ideas: [(title: String, artist: String)], mood: String) async -> [Song] {
        var found: [Song] = []

        await withTaskGroup(of: (Int, Song?).self) { group in
            for (index, idea) in ideas.prefix(5).enumerated() {
                group.addTask { (index, await verify(title: idea.title, artist: idea.artist)) }
            }
            var matches: [Int: Song] = [:]
            for await (index, song) in group { matches[index] = song }
            found = matches.sorted { $0.key < $1.key }.map(\.value)
        }

        if found.count < 3 { found += await search(mood, limit: 10).map(\.song) }

        var seenTitles = Set<String>(), seenArtists = Set<String>()
        return Array(found.filter {
            seenTitles.insert(simplify($0.title)).inserted && seenArtists.insert(simplify($0.artist)).inserted
        }.prefix(3))
    }

    private static func verify(title: String, artist: String) async -> Song? {
        let wantedTitle = simplify(title), wantedArtist = simplify(artist)
        guard !wantedTitle.isEmpty, !wantedArtist.isEmpty else { return nil }
        return await search("\(title) \(artist)", limit: 5).first {
            let foundTitle = simplify($0.trackName), foundArtist = simplify($0.artistName)
            return foundTitle.hasPrefix(wantedTitle)
                && (foundArtist.contains(wantedArtist) || wantedArtist.contains(foundArtist))
        }?.song
    }

    private static func search(_ term: String, limit: Int) async -> [Track] {
        var url = URLComponents(string: "https://itunes.apple.com/search")!
        url.queryItems = [
            URLQueryItem(name: "term", value: term),
            URLQueryItem(name: "entity", value: "song"),
            URLQueryItem(name: "limit", value: String(limit)),
            URLQueryItem(name: "country", value: Locale.current.region?.identifier ?? "US"),
        ]
        let request = URLRequest(url: url.url!, timeoutInterval: 5)
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200
        else { return [] }
        return (try? JSONDecoder().decode(Response.self, from: data))?.results ?? []
    }

    private static func simplify(_ text: String) -> String {
        text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
            .filter { $0.isLetter || $0.isNumber }
    }
}
