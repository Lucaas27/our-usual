import ExpoModulesCore
import ImageIO
import Vision

/// One line of words, in the photo's own pixels, from its top left corner.
@Record
struct MenuLine {
  var text: String = ""
  var left: Double = 0
  var top: Double = 0
  var width: Double = 0
  var height: Double = 0
}

@Record
struct MenuText {
  var width: Double = 0
  var height: Double = 0
  var lines: [MenuLine] = []
}

struct UnreadablePhoto: Error {}

/// Apple's own text reader. It runs on the phone, so the photo goes nowhere.
@ExpoModule("MenuReader")
public final class MenuReaderModule: Module {
  @JS(.concurrent)
  func readAsync(uri: String) async throws -> MenuText {
    guard let url = URL(string: uri),
      let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
    else {
      throw UnreadablePhoto()
    }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-GB", "fr-FR", "it-IT", "es-ES"]
    // It would "correct" dishes that aren't in its dictionary.
    request.usesLanguageCorrection = false
    try VNImageRequestHandler(cgImage: image).perform([request])

    let width = Double(image.width)
    let height = Double(image.height)
    let lines = (request.results ?? []).compactMap { found -> MenuLine? in
      guard let text = found.topCandidates(1).first?.string else { return nil }
      let box = found.boundingBox
      // Apple measures from the bottom.
      return MenuLine(
        text: text, left: box.minX * width, top: (1 - box.maxY) * height,
        width: box.width * width, height: box.height * height)
    }
    return MenuText(width: width, height: height, lines: lines)
  }
}
