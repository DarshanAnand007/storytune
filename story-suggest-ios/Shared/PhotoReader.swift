import CoreGraphics
import Foundation
import ImageIO
import Vision

struct PhotoDetails: Codable, Sendable {
    let labels: [String]
    let faceCount: Int
    let text: [String]
}

enum PhotoError: LocalizedError {
    case unreadable
    var errorDescription: String? { "That photo could not be opened. Please try another one." }
}

/// Reads a photo on the device using Apple's Vision framework.
enum PhotoReader {
    private static let maxSide = 1600
    /// Words from Instagram's own screens, which are not part of the photo.
    private static let interfaceWords: Set<String> = [
        "your story", "your stories", "close friends", "share", "next", "done", "add a caption",
        "add a caption...", "aa", "send to", "send message", "reply", "edit", "music", "stickers",
    ]

    static func read(_ data: Data) async throws -> PhotoDetails {
        let image = try load(data)

        async let classifications = ClassifyImageRequest().perform(on: image)
        async let faces = DetectFaceRectanglesRequest().perform(on: image)
        async let lines = RecognizeTextRequest().perform(on: image)

        let all = try await classifications
        let ranked = all.sorted { $0.confidence > $1.confidence }
        let sure = ranked.filter { $0.hasMinimumRecall(0.01, forPrecision: 0.8) }
        // When few things are certain, include the best guesses so the AI has something to use.
        let labels = (sure.count >= 3 ? sure : ranked.filter { $0.confidence > 0.05 })
            .prefix(8)
            .map { $0.identifier.replacingOccurrences(of: "_", with: " ") }

        // Faces and text only add detail, so a failure there should not stop the result.
        let faceCount = ((try? await faces) ?? []).count
        let text = ((try? await lines) ?? [])
            .compactMap { $0.topCandidates(1).first?.string }
            .filter { $0.count > 2 && !interfaceWords.contains($0.lowercased()) }
            .prefix(5)

        return PhotoDetails(labels: labels, faceCount: faceCount, text: Array(text))
    }

    private static func load(_ data: Data) throws -> CGImage {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxSide,
        ]
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
        else { throw PhotoError.unreadable }

        // Phone screenshots are very tall. Trim the status bar and Instagram's buttons.
        let width = CGFloat(image.width), height = CGFloat(image.height)
        guard height / width > 1.9 else { return image }
        let middle = CGRect(x: 0, y: height * 0.1, width: width, height: height * 0.76)
        return image.cropping(to: middle) ?? image
    }
}
