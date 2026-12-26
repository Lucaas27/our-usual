// The real map needs a phone, so tests get a plain view in its place.
jest.mock("@maplibre/maplibre-react-native", () => {
  const { View } = jest.requireActual("react-native");
  const { useImperativeHandle } = jest.requireActual("react");
  const moves = { easeTo: jest.fn(), fitBounds: jest.fn() };
  return {
    moves,
    Map: ({ children, ...props }: { children?: unknown }) => (
      <View testID="map" {...props}>
        {children as never}
      </View>
    ),
    Camera: ({ ref, ...props }: { ref?: unknown }) => {
      useImperativeHandle(ref, () => moves);
      return <View testID="camera" {...props} />;
    },
    Marker: ({ children, ...props }: { children?: unknown }) => (
      <View testID="pin" {...props}>
        {children as never}
      </View>
    ),
    UserLocation: () => <View testID="you" />,
    // Until a test says otherwise, the phone doesn't know where it is.
    useCurrentPosition: jest.fn(),
    Images: () => null,
    GeoJSONSource: ({ id, children, ...props }: { id: string; children?: unknown }) => (
      <View testID={`source-${id}`} {...props}>
        {children as never}
      </View>
    ),
    Layer: () => null,
  };
});

// Tests never reach the live server. One that needs an answer makes up its own.
globalThis.fetch = async () => {
  throw new Error("no signal");
};

// The router's stand-in for this animation library lacks a part that gestures look for. The app
// doesn't use it, and gestures work without it.
jest.mock(
  "react-native-gesture-handler/lib/module/handlers/gestures/reanimatedWrapper",
  () => ({}),
);

// Until a test says otherwise, the phone hasn't asked about location yet.
// The real one loads Expo again, which would put its own `fetch` over a test's stand-in.
jest.mock("expo-device", () => ({ modelName: "iPhone 17" }));
jest.mock("expo-location", () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })),
  requestForegroundPermissionsAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

// A web page opens over the app, and only a phone can draw one.
jest.mock("expo-web-browser", () => ({
  WebBrowserPresentationStyle: { PAGE_SHEET: "pageSheet" },
  openBrowserAsync: jest.fn(async () => ({ type: "cancel" })),
  dismissBrowser: jest.fn(async () => ({ type: "dismiss" })),
}));

// Until a test says otherwise, no other app has shared anything.
jest.mock("expo-sharing", () => ({
  getSharedPayloads: jest.fn(() => []),
  clearSharedPayloads: jest.fn(),
}));

// Until a test says otherwise, the phone hasn't asked about notifications yet.
jest.mock("expo-notifications", () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(),
  getDevicePushTokenAsync: jest.fn(async () => ({ type: "ios", data: "ABC123" })),
  unregisterForNotificationsAsync: jest.fn(async () => undefined),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  useLastNotificationResponse: jest.fn(),
  clearLastNotificationResponse: jest.fn(),
}));

// The phone's database also needs a phone. Node has a real SQLite, so tests run the same SQL.
jest.mock("expo-sqlite", () => {
  const { DatabaseSync } = jest.requireActual("node:sqlite");
  return {
    openDatabaseSync: () => {
      const real = new DatabaseSync(":memory:");
      return {
        execSync: (sql: string) => real.exec(sql),
        runSync: (sql: string, values: unknown[] = []) => real.prepare(sql).run(...values),
        getAllSync: (sql: string, values: unknown[] = []) => real.prepare(sql).all(...values),
        withTransactionSync: (task: () => void) => {
          real.exec("BEGIN");
          try {
            task();
            real.exec("COMMIT");
          } catch (error) {
            real.exec("ROLLBACK");
            throw error;
          }
        },
      };
    },
  };
});

// Files are real ones, in a temporary folder, so tests can count what is left behind.
jest.mock("expo-file-system", () => {
  const fs = jest.requireActual("node:fs");
  const path = jest.requireActual("node:path");
  const root = fs.mkdtempSync(path.join(jest.requireActual("node:os").tmpdir(), "tastediary-"));
  class Item {
    path: string;
    constructor(...parts: (string | { uri: string })[]) {
      const whole = parts.map((part) => (typeof part === "string" ? part : part.uri));
      this.path = path.join(...whole.map((part) => part.replace("file://", "")));
    }
    get uri() {
      return `file://${this.path}`;
    }
    get name() {
      return path.basename(this.path);
    }
    get exists() {
      return fs.existsSync(this.path);
    }
    delete() {
      fs.rmSync(this.path, { recursive: true });
    }
  }
  class File extends Item {
    copySync(to: File) {
      fs.copyFileSync(this.path, to.path);
    }
    write(content: string | Uint8Array) {
      fs.mkdirSync(path.dirname(this.path), { recursive: true });
      fs.writeFileSync(this.path, content);
    }
    writeSync(content: string | Uint8Array) {
      this.write(content);
    }
    create() {
      this.write("");
    }
    async bytes() {
      return new Uint8Array(fs.readFileSync(this.path));
    }
    open() {
      const file = fs.openSync(this.path, "r+");
      return {
        writeBytes: async (bytes: Uint8Array) => void fs.writeSync(file, bytes),
        close: () => fs.closeSync(file),
      };
    }
    textSync() {
      return fs.readFileSync(this.path, "utf8");
    }
  }
  class Directory extends Item {
    create() {
      fs.mkdirSync(this.path, { recursive: true });
    }
    list() {
      return fs.readdirSync(this.path).map((name: string) => new File(this.path, name));
    }
    listAsRecords() {
      return fs
        .readdirSync(this.path, { withFileTypes: true })
        .map((item: { name: string; isDirectory: () => boolean }) => ({
          isDirectory: item.isDirectory(),
          uri: `file://${this.path}/${encodeURIComponent(item.name)}${item.isDirectory() ? "/" : ""}`,
        }));
    }
  }
  return {
    File,
    FileMode: { ReadWrite: "rw" },
    Directory,
    Paths: {
      document: new Directory(root, "Documents"),
      cache: new Directory(root, "Library", "Caches"),
    },
  };
});

// Shrinking needs a phone too. The stand-in writes a new file, as the real one does. Like the real
// one, it draws a small photo again only when asked to, and otherwise carries over what is inside.
jest.mock("expo-image-manipulator", () => {
  const { File, Paths } = jest.requireMock("expo-file-system");
  let made = 0;
  return {
    SaveFormat: { JPEG: "jpeg" },
    ImageManipulator: {
      manipulate: (uri: string) => {
        let isDrawn = false;
        const context = {
          rotate: () => {
            isDrawn = true;
            return context;
          },
          release: () => undefined,
          renderAsync: async () => {
            const text = new File(uri).textSync();
            if (text === "broken") throw new Error("not a picture");
            return {
              release: () => undefined,
              saveAsync: async () => {
                const file = new File(Paths.cache, "ImageManipulator", `${++made}.jpg`);
                file.write(isDrawn ? `small ${text}` : `small ${text} with its thumbnail`);
                return { uri: file.uri };
              },
            };
          },
        };
        return context;
      },
    },
  };
});

jest.mock("expo-image-picker", () => ({
  UIImagePickerPreferredAssetRepresentationMode: { Current: "current" },
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

// The keychain, Apple's sign-in and Google's all belong to the phone.
jest.mock("expo-secure-store", () => {
  const kept = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK: 0,
    getItem: (name: string) => kept.get(name) ?? null,
    setItemAsync: async (name: string, value: string) => void kept.set(name, value),
    deleteItemAsync: async (name: string) => void kept.delete(name),
  };
});
jest.mock("expo-apple-authentication", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    AppleAuthenticationButtonType: { SIGN_IN: 0 },
    AppleAuthenticationButtonStyle: { WHITE: 0, BLACK: 2 },
    AppleAuthenticationScope: { FULL_NAME: 0 },
    AppleAuthenticationButton: ({ onPress }: { onPress: () => void }) => (
      <Pressable accessibilityRole="button" onPress={onPress}>
        <Text>Sign in with Apple</Text>
      </Pressable>
    ),
    signInAsync: jest.fn(),
  };
});
jest.mock("expo-auth-session", () => ({
  Prompt: { SelectAccount: "select_account" },
  AuthRequest: jest.fn(),
  exchangeCodeAsync: jest.fn(),
}));

// Signing in is offered the first time the app opens. The tests about that take this away.
jest.requireActual("../src/settings").saveSetting("sign-in-offered", "yes");

// The real postcodes, which the app reads from its own files.
jest.mock("../assets/postcodes.bin", () => 1, { virtual: true });
jest.mock("expo-asset", () => ({
  ...jest.requireActual("expo-asset"),
  Asset: {
    ...jest.requireActual("expo-asset").Asset,
    fromModule: () => ({
      downloadAsync: async () => undefined,
      localUri: `file://${jest.requireActual("node:path").resolve("assets/postcodes.bin")}`,
    }),
  },
}));
