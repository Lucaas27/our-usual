const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod, withXcodeProject } = require("expo/config-plugins");
const withSharing = require("expo-sharing/app.plugin.js").default;

// Puts TasteDiary in the iPhone's share sheet. Expo makes the part that runs there, which is a small
// app of its own inside ours, and this adds what it leaves out: a proper name, the list of phone
// features it uses, which Apple asks of every app, and more about what was shared.

// Expo's name for that part. The TestFlight workflow looks for it too.
const target = "expo-sharing-extension";
const manifest = "PrivacyInfo.xcprivacy";

// Expo's own rule offers us only when all that is shared is a page or words. Apple Maps adds a contact
// card, so it left us out. This asks for one page or some words among it, and never a file.
const pageOrWords = `SUBQUERY(extensionItems, $item, SUBQUERY($item.attachments, $one,
  (ANY $one.registeredTypeIdentifiers UTI-CONFORMS-TO "public.url"
    OR ANY $one.registeredTypeIdentifiers UTI-CONFORMS-TO "public.plain-text")
  AND NOT ANY $one.registeredTypeIdentifiers UTI-CONFORMS-TO "public.file-url"
).@count >= 1).@count >= 1`.replace(/\s+/g, " ");

// Expo passes on only what is attached, such as a link. This leaves out photos and files, which we
// don't use, and adds two things that the app would otherwise have to look up:
// - The place itself, which Apple Maps attaches beside a short link that names nothing. It goes first,
//   as the kind of link that says the name and position.
// - The title that many apps give beside a link. It goes last, after words someone chose to share.
const changes = [
  ["import AVFoundation\n", "import AVFoundation\nimport MapKit\n"],
  [
    `      for provider in attachments {
        if let payload = await parseProvider(provider) {
          results.append(payload)
        }
      }
`,
    `      for provider in attachments {
        if let place = await placeLink(provider) {
          results.insert(place, at: 0)
        }
        let isWanted = [UTType.url, .plainText].contains {
          provider.hasItemConformingToTypeIdentifier($0.identifier)
        } && !provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier)
        if isWanted, let payload = await parseProvider(provider) {
          results.append(payload)
        }
      }

      let title = [item.attributedTitle, item.attributedContentText]
        .compactMap { $0?.string.trimmingCharacters(in: .whitespacesAndNewlines) }
        .first { !$0.isEmpty }
      if let title, !results.isEmpty {
        results.append(SharePayload(type: .text, value: title, mimeType: "text/plain", metadata: nil))
      }
`,
  ],
  [
    "  // MARK: - Handlers\n",
    `  private func placeLink(_ provider: NSItemProvider) async -> SharePayload? {
    guard provider.canLoadObject(ofClass: MKMapItem.self) else { return nil }
    return await withCheckedContinuation { continuation in
      _ = provider.loadObject(ofClass: MKMapItem.self) { object, _ in
        guard let place = object as? MKMapItem, let name = place.name,
          var link = URLComponents(string: "https://maps.apple.com/place") else {
          continuation.resume(returning: nil)
          return
        }
        let pin = place.placemark.coordinate
        link.queryItems = [
          URLQueryItem(name: "name", value: name),
          URLQueryItem(name: "coordinate", value: "\\(pin.latitude),\\(pin.longitude)")
        ]
        // Left alone, a plus would be read as a space.
        link.percentEncodedQuery = link.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        continuation.resume(returning: link.string.map {
          SharePayload(type: .url, value: $0, mimeType: "text/html", metadata: nil)
        })
      }
    }
  }

  // MARK: - Handlers
`,
  ],
];

module.exports = function withShareFromOtherApps(config) {
  // The changes that are asked for first are made last, so these come after Expo's.
  const named = withDangerousMod(config, [
    "ios",
    (ios) => {
      const folder = path.join(ios.modRequest.platformProjectRoot, target);
      const plist = path.join(folder, "Info.plist");
      const before = fs.readFileSync(plist, "utf8");
      const after = before.replace(
        /(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*/,
        `$1${ios.name}`,
      );
      if (after === before) throw new Error("The share sheet's name isn't where it was");
      fs.writeFileSync(plist, after);
      const code = path.join(folder, "ShareIntoViewController.swift");
      const swift = changes.reduce(
        (text, [from, to]) => {
          if (text.split(from).length !== 2) {
            throw new Error("The share sheet's code isn't what it was");
          }
          // Not as plain text, because a dollar sign would mean something there.
          return text.replace(from, () => to);
        },
        fs.readFileSync(code, "utf8"),
      );
      fs.writeFileSync(code, swift);
      fs.copyFileSync(path.join(__dirname, manifest), path.join(folder, manifest));
      return ios;
    },
  ]);
  const listed = withXcodeProject(named, (project) => {
    addToExtension(project.modResults);
    return project;
  });
  return withSharing(listed, {
    ios: {
      enabled: true,
      extensionBundleIdentifier: `${config.ios.bundleIdentifier}.share`,
      appGroupId: `group.${config.ios.bundleIdentifier}`,
      activationRule: pageOrWords,
    },
  });
};

function addToExtension(project) {
  const { objects } = project.hash.project;
  const group = project.findPBXGroupKey({ path: target });
  const [, extension] =
    Object.entries(objects.PBXNativeTarget).find(([, { name }]) => name === target) ?? [];
  const resources = extension?.buildPhases
    .map(({ value }) => objects.PBXResourcesBuildPhase[value])
    .find(Boolean);
  if (!group || !resources) throw new Error("Expo's part for the share sheet isn't where it was");
  if (resources.files.some(({ comment }) => comment.startsWith(manifest))) return;
  const file = project.addFile(manifest, group, { lastKnownFileType: "text.xml" });
  file.uuid = project.generateUuid();
  file.group = "Resources";
  project.addToPbxBuildFileSection(file);
  resources.files.push({ value: file.uuid, comment: `${manifest} in Resources` });
}
