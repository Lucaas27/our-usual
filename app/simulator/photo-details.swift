// Makes test photos full of made-up hidden details, and looks for those in files.
//   swift photo-details.swift make FOLDER
//   swift photo-details.swift find FILE-OR-FOLDER...   Lists what it finds. Stops with 3 if anything.
import Foundation
import ImageIO
import UniformTypeIdentifiers

// A place in the middle of the Indian Ocean. No real photo has any of these.
let latitude = 12.3456, longitude = 98.7654
let camera = "Madeupcamera", owner = "Madeupowner", caption = "Madeupcaption", program = "Madeupprogram"
let taken = "2001:02:03 04:05:06"
let words = [camera, owner, caption, program, taken, "2001-02-03T04:05:06", "GPSLatitude"]

func fail(_ why: String) -> Never {
  FileHandle.standardError.write(Data("FAILED: \(why)\n".utf8))
  exit(1)
}

struct Photo {
  let name: String, type: UTType, width: Int, height: Int
  var turned = 1, hasXmpToo = false
}

// The app draws a photo again only if it is over 1600 across or turned, so there are some of each.
let photos = [
  Photo(name: "large.jpg", type: .jpeg, width: 4000, height: 3000),
  Photo(name: "large.heic", type: .heic, width: 4000, height: 2800),
  Photo(name: "large.png", type: .png, width: 2000, height: 1200),
  Photo(name: "turned.jpg", type: .jpeg, width: 4000, height: 2400, turned: 6),
  Photo(name: "small-with-xmp.jpg", type: .jpeg, width: 1000, height: 500, hasXmpToo: true),
  Photo(name: "small.heic", type: .heic, width: 1000, height: 450),
]

/// A plain colour with a stripe, so that they can be told apart.
func picture(_ photo: Photo, _ index: Int) -> CGImage {
  let context = CGContext(
    data: nil, width: photo.width, height: photo.height, bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  let part = CGFloat(index) / CGFloat(photos.count)
  context.setFillColor(red: part, green: 1 - part, blue: 0.5, alpha: 1)
  context.fill(CGRect(x: 0, y: 0, width: photo.width, height: photo.height))
  context.setFillColor(red: 1, green: 1, blue: 1, alpha: 1)
  context.fill(CGRect(x: 0, y: 0, width: photo.width, height: photo.height * (index + 1) / 10))
  return context.makeImage()!
}

/// Puts a block of XMP after the first two bytes of a JPEG, as other apps do.
func withXmp(_ jpeg: Data) -> Data {
  let xmp = """
    http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF \
    xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" \
    xmlns:exif="http://ns.adobe.com/exif/1.0/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" \
    exif:GPSLatitude="12,20.736S" exif:GPSLongitude="98,45.924E" xmp:CreatorTool="\(program)" \
    xmp:CreateDate="2001-02-03T04:05:06"/></rdf:RDF></x:xmpmeta>
    """
  let length = xmp.utf8.count + 2
  return jpeg.prefix(2) + Data([0xFF, 0xE1, UInt8(length >> 8), UInt8(length & 255)])
    + Data(xmp.utf8) + jpeg.dropFirst(2)
}

func make(in folder: URL) throws {
  try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  for (index, photo) in photos.enumerated() {
    let details: [CFString: Any] = [
      kCGImagePropertyOrientation: photo.turned,
      kCGImagePropertyGPSDictionary: [
        kCGImagePropertyGPSLatitude: latitude, kCGImagePropertyGPSLatitudeRef: "S",
        kCGImagePropertyGPSLongitude: longitude, kCGImagePropertyGPSLongitudeRef: "E",
      ],
      kCGImagePropertyTIFFDictionary: [
        kCGImagePropertyTIFFMake: camera, kCGImagePropertyTIFFModel: camera,
        kCGImagePropertyTIFFArtist: owner, kCGImagePropertyTIFFImageDescription: caption,
        kCGImagePropertyTIFFSoftware: program, kCGImagePropertyTIFFDateTime: taken,
      ],
      kCGImagePropertyExifDictionary: [
        kCGImagePropertyExifDateTimeOriginal: taken, kCGImagePropertyExifCameraOwnerName: owner,
        kCGImagePropertyExifUserComment: caption, kCGImagePropertyExifLensModel: camera,
      ],
      // Many cameras keep a second, smaller picture inside.
      kCGImageDestinationEmbedThumbnail: true,
    ]
    let data = NSMutableData()
    let type = photo.type.identifier as CFString
    guard let file = CGImageDestinationCreateWithData(data, type, 1, nil) else {
      fail("this Mac can't write \(photo.name)")
    }
    CGImageDestinationAddImage(file, picture(photo, index), details as CFDictionary)
    guard CGImageDestinationFinalize(file) else { fail("couldn't write \(photo.name)") }
    let bytes = photo.hasXmpToo ? withXmp(data as Data) : data as Data
    let url = folder.appendingPathComponent(photo.name)
    try bytes.write(to: url)
    // If it can't find them here, finding none in the app would mean nothing.
    let found = Set(findings(url))
    let expected = ["a location", camera, owner, caption, taken]
      + (photo.type == .png ? [] : ["a thumbnail"])
    let missing = expected.filter { !found.contains($0) }
    if !missing.isEmpty { fail("\(photo.name) was made without \(missing)") }
    if photo.hasXmpToo && !found.contains("GPSLatitude") { fail("\(photo.name) has no XMP") }
  }
}

/// What a plain picture says of itself. Anything else counts as a hidden detail.
let harmless: Set<String> = [
  "ColorModel", "Depth", "PixelWidth", "PixelHeight", "ProfileName", "Orientation", "DPIWidth",
  "DPIHeight", "HasAlpha", "IsIndexed", "IsFloat", "PrimaryImage", "{JFIF}", "{TIFF}.Orientation",
  "{TIFF}.XResolution", "{TIFF}.YResolution", "{TIFF}.ResolutionUnit", "{Exif}.ColorSpace",
  "{Exif}.PixelXDimension", "{Exif}.PixelYDimension", "{Exif}.ExifVersion",
  "{Exif}.ComponentsConfiguration", "{Exif}.FlashPixVersion", "{Exif}.SceneCaptureType",
]

func findings(_ url: URL) -> [String] {
  guard let bytes = try? Data(contentsOf: url, options: .mappedIfSafe) else {
    fail("couldn't read \(url.path)")
  }
  var found = words.filter { word in
    [String.Encoding.utf8, .utf16LittleEndian, .utf16BigEndian]
      .contains { bytes.range(of: word.data(using: $0)!) != nil }
  }
  guard let source = CGImageSourceCreateWithData(bytes as CFData, nil),
    let details = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any]
  else { return found }
  if details["{GPS}"] != nil { found.append("a location") }
  // It can show what someone had cropped away. In a JPEG it is one more JPEG, after the first bytes.
  let isJpeg = bytes.starts(with: [0xFF, 0xD8])
  let mark = isJpeg ? Data([0xFF, 0xD8, 0xFF]) : Data("thmb".utf8)
  if bytes.dropFirst(isJpeg ? 2 : 0).range(of: mark) != nil { found.append("a thumbnail") }
  for (name, value) in details where !harmless.contains(name) {
    guard let group = value as? [String: Any] else {
      found.append(name)
      continue
    }
    found += group.keys.map { "\(name).\($0)" }.filter { !harmless.contains($0) }
  }
  return found
}

/// JPEG blocks before the picture itself, so that one that ImageIO doesn't read is seen too.
func blocks(_ url: URL) -> String {
  guard let bytes = try? [UInt8](Data(contentsOf: url)), bytes.starts(with: [0xFF, 0xD8]) else {
    return ""
  }
  var names: [String] = [], at = 2
  while at + 4 <= bytes.count, bytes[at] == 0xFF, bytes[at + 1] != 0xDA {
    let length = Int(bytes[at + 2]) << 8 + Int(bytes[at + 3])
    if (0xE0...0xEF).contains(bytes[at + 1]) || bytes[at + 1] == 0xFE {
      let kind = bytes[at + 1] == 0xFE ? "comment" : "APP\(bytes[at + 1] - 0xE0)"
      let text = bytes[(at + 4)..<min(at + 2 + length, bytes.count)].prefix { $0 > 31 && $0 < 127 }
      names.append("\(kind) \(String(decoding: text, as: UTF8.self)) (\(length) bytes)")
    }
    at += 2 + length
  }
  return names.joined(separator: ", ")
}

func files(_ path: String) -> [URL] {
  let url = URL(fileURLWithPath: path)
  var isFolder: ObjCBool = false
  guard FileManager.default.fileExists(atPath: path, isDirectory: &isFolder) else {
    fail("\(path) isn't there")
  }
  guard isFolder.boolValue else { return [url] }
  let inside = FileManager.default.enumerator(at: url, includingPropertiesForKeys: [.isRegularFileKey])
  return (inside?.allObjects as? [URL] ?? [])
    .filter { (try? $0.resourceValues(forKeys: [.isRegularFileKey]))?.isRegularFile == true }
}

let arguments = Array(CommandLine.arguments.dropFirst())
switch arguments.first {
case "make" where arguments.count == 2:
  try make(in: URL(fileURLWithPath: arguments[1]))
case "find" where arguments.count > 1:
  var isClean = true
  let all = arguments.dropFirst().flatMap(files)
  for url in all {
    let found = findings(url)
    if !found.isEmpty { isClean = false }
    let inside = blocks(url)
    if found.isEmpty && inside.isEmpty { continue }
    print("\(url.lastPathComponent): \(found.isEmpty ? "clean" : found.sorted().joined(separator: ", "))")
    if !inside.isEmpty { print("  blocks: \(inside)") }
  }
  print("Looked in \(all.count) files")
  exit(isClean ? 0 : 3)
default:
  fail("say: make FOLDER, or find FILE-OR-FOLDER...")
}
