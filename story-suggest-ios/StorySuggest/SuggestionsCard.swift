import AppIntents
import SwiftUI

/// Used both in the card over Instagram and inside the app.
struct SuggestionsCard: View {
    let suggestions: Suggestions?

    var body: some View {
        if let suggestions {
            VStack(alignment: .leading, spacing: 10) {
                ForEach(suggestions.captions, id: \.self) { caption in
                    let copied = suggestions.copiedCaption == caption
                    Button(intent: CopyCaptionIntent(caption: caption)) {
                        HStack {
                            Text(caption).multilineTextAlignment(.leading)
                            Spacer(minLength: 12)
                            Image(systemName: copied ? "checkmark" : "doc.on.doc")
                        }
                        .frame(maxWidth: .infinity, minHeight: 32)
                    }
                    .buttonStyle(.bordered)
                    .accessibilityHint(copied ? "Copied" : "Copies this caption")
                }

                if suggestions.songs.isEmpty {
                    Text("Songs need an internet connection.").foregroundStyle(.secondary)
                } else {
                    Text("Search in Instagram Music").font(.headline).padding(.top, 4)
                    ForEach(suggestions.songs) { song in
                        Text("\(song.title) – \(song.artist)").lineLimit(2)
                    }
                }

                if !suggestions.usedAI {
                    Text("Simple captions, because the AI could not read this photo.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            .padding()
        } else {
            Text("No suggestions yet.").padding()
        }
    }
}
