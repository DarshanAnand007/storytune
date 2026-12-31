import PhotosUI
import SwiftUI

@main
struct StorySuggestApp: App {
    var body: some Scene {
        WindowGroup { HomeView() }
    }
}

struct HomeView: View {
    @Environment(\.openURL) private var openURL
    @AppStorage("style") private var style = CaptionStyle.friendly
    // Watching the stored value refreshes the screen when Copy is tapped.
    @AppStorage(SuggestionStore.key, store: SuggestionStore.defaults) private var latest: Data?
    @State private var picked: PhotosPickerItem?
    @State private var isWorking = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Style", selection: $style) {
                        ForEach(CaptionStyle.allCases) { Text($0.name).tag($0) }
                    }
                    PhotosPicker("Choose a photo", selection: $picked, matching: .images)
                        .disabled(isWorking)
                    if isWorking { ProgressView("Looking at your photo…") }
                    if let errorMessage { Text(errorMessage).foregroundStyle(.red) }
                }

                if let latest, let suggestions = try? JSONDecoder().decode(Suggestions.self, from: latest) {
                    Section("Suggestions") {
                        SuggestionsCard(suggestions: suggestions).listRowInsets(EdgeInsets())
                        Button("Open Instagram") { openURL(URL(string: "instagram://app")!) }
                    }
                }

                Section("Set up the keyboard") {
                    Text("1. In Settings > General > Keyboard > Keyboards, add Story Suggest.")
                    Text("2. Tap it and turn on Allow Full Access, so it can show your suggestions and find songs.")
                    Text("3. To avoid switching, use Edit in the same list to move it to the top.")
                }

                Section("Read a photo inside Instagram") {
                    Text("1. In Shortcuts, create a shortcut with Take Screenshot.")
                    Text("2. Add Suggest Caption and Song, and set Photo to Screenshot.")
                    Text("3. In Settings, assign it to the Action Button, or to Accessibility > Touch > Back Tap.")
                    Button("Open Shortcuts") { openURL(URL(string: "shortcuts://")!) }
                }

                Section {
                    Text("Your photo is read on this iPhone and is not uploaded. The keyboard does not save or send what you type in other apps. Song names or mood words are sent to Apple to find real songs.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Story Suggest")
        }
        .onChange(of: picked) { _, item in
            guard let item else { return }
            picked = nil
            Task { await suggest(for: item) }
        }
    }

    private func suggest(for item: PhotosPickerItem) async {
        isWorking = true
        errorMessage = nil
        defer { isWorking = false }
        do {
            guard let data = try await item.loadTransferable(type: Data.self) else { throw PhotoError.unreadable }
            SuggestionStore.save(try await SuggestionEngine.suggest(for: data, style: style))
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
