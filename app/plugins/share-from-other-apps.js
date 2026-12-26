const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod, withXcodeProject } = require("expo/config-plugins");
const withSharing = require("expo-sharing/app.plugin.js").default;

// Puts TasteDiary in the iPhone's share sheet. Expo makes the part that runs there, which is a small
// app of its own inside ours, and this adds what it leaves out: a proper name, the list of phone
// features it uses, which Apple asks of every app, and the title of the page that was shared.

// Expo's name for that part. The TestFlight workflow looks for it too.
const target = "expo-sharing-extension";
const manifest = "PrivacyInfo.xcprivacy";

// Expo passes on only what is attached, such as a link. Many apps give its title beside it. It goes
// last, so that words someone chose to share come before it.
const attached = `          results.append(payload)
        }
      }
`;
const titled = `${attached}
      let title = [item.attributedTitle, item.attributedContentText]
        .compactMap { $0?.string.trimmingCharacters(in: .whitespacesAndNewlines) }
        .first { !$0.isEmpty }
      if let title, !results.isEmpty {
        results.append(SharePayload(type: .text, value: title, mimeType: "text/plain", metadata: nil))
      }
`;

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
      const swift = fs.readFileSync(code, "utf8");
      if (swift.split(attached).length !== 2) {
        throw new Error("The share sheet's code isn't what it was");
      }
      // Not a pattern, because the code has dollar signs in it.
      fs.writeFileSync(
        code,
        swift.replace(attached, () => titled),
      );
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
      activationRule: { supportsText: true, supportsWebUrlWithMaxCount: 1 },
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
