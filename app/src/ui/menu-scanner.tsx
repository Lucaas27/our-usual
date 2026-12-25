import {
  type ImagePickerOptions,
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
  UIImagePickerPreferredAssetRepresentationMode as Representation,
} from "expo-image-picker";
import { ScanText, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { type Menu, type MenuDish, readMenu } from "../menu";
import { clearOriginals, deletePhoto, preparePhoto } from "../photos";
import { countOf, toPounds } from "../places";
import { onPicture, useTheme } from "../theme";
import { Button } from "./button";
import { DishChip } from "./dish-chip";
import { PictureButton } from "./rim";
import { Text } from "./text";

/** Small print needs more detail than a photo that is kept. */
const longestSide = 2600;

/** How far a dish's outline is above and below its line. */
const around = 4;

const problems = {
  "camera-off": "TasteDiary can’t use the camera. You can turn it on in Settings.",
  "no-words": "No words found in that photo. Try closer, or with more light.",
  failed: "That didn’t work. Try again, or choose another photo.",
};

type Props = {
  /** How many more dishes the visit can have. */
  room: number;
  /** The total is missing when the menu didn't show a price for each. */
  onAdd: (names: string[], totalPence?: number) => void;
};

/** Reads a photo of a menu, to tap what you had on it. The photo is deleted straight after. */
export function ScanMenu({ room, onAdd }: Props) {
  const { colours, isDark } = useTheme();
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<keyof typeof problems>();
  const [scan, setScan] = useState<{ uri: string; menu: Menu }>();
  const file = useRef<string>(undefined);
  const open = useRef(true);

  const clear = () => {
    if (file.current) deletePhoto(file.current);
    file.current = undefined;
  };
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      if (file.current) deletePhoto(file.current);
    };
  }, []);

  const read = async (from: "camera" | "library") => {
    setProblem(undefined);
    setReading(true);
    try {
      if (from === "camera" && !(await requestCameraPermissionsAsync()).granted) {
        setProblem("camera-off");
        return;
      }
      const options: ImagePickerOptions = {
        mediaTypes: "images",
        // Skips a needless conversion, because the photo is made again anyway.
        preferredAssetRepresentationMode: Representation.Current,
      };
      const { assets } = await (from === "camera" ? launchCameraAsync : launchImageLibraryAsync)(
        options,
      );
      const original = assets?.[0]?.uri;
      if (!original) return;
      const uri = await preparePhoto(original, longestSide);
      if (!open.current) {
        deletePhoto(uri);
        return;
      }
      file.current = uri;
      const menu = await readMenu(uri);
      if (!open.current) return;
      if (menu.dishes.length > 0) {
        setScan({ uri, menu });
      } else {
        clear();
        setProblem("no-words");
      }
    } catch (error) {
      console.error(error);
      clear();
      clearOriginals();
      setProblem("failed");
    } finally {
      setReading(false);
    }
  };

  const choose = () =>
    Alert.alert(
      "Scan the menu",
      undefined,
      [
        { text: "Take a photo", onPress: () => void read("camera") },
        { text: "Choose a photo", onPress: () => void read("library") },
        { text: "Cancel", style: "cancel" },
      ],
      { cancelable: true, userInterfaceStyle: isDark ? "dark" : "light" },
    );
  const close = () => {
    setScan(undefined);
    clear();
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Scan the menu"
        accessibilityState={{ disabled: reading, busy: reading }}
        disabled={reading}
        onPress={choose}
        style={[styles.row, { backgroundColor: colours.card }]}
      >
        {reading ? (
          <ActivityIndicator color={colours.accent} />
        ) : (
          <ScanText size={26} color={colours.accent} />
        )}
        <View style={{ flexShrink: 1 }}>
          <Text weight={600}>{reading ? "Reading the menu" : "Scan the menu"}</Text>
          <Text size={14} colour={colours.muted}>
            Take or choose a photo, then tap what you had
          </Text>
        </View>
      </Pressable>
      {problem ? <Text accessibilityRole="alert">{problems[problem]}</Text> : null}
      {problem === "camera-off" ? (
        <Button
          label="Open Settings"
          tone="card"
          height={44}
          style={{ alignSelf: "flex-start" }}
          onPress={() => void Linking.openSettings()}
        />
      ) : null}
      {scan ? (
        <Modal animationType="fade" statusBarTranslucent onRequestClose={close}>
          <SafeAreaProvider>
            <Scan
              {...scan}
              room={room}
              onClose={close}
              onAdd={(names, total) => {
                close();
                onAdd(names, total);
              }}
            />
          </SafeAreaProvider>
        </Modal>
      ) : null}
    </>
  );
}

/** The space that a tap has around a printed line: enough for a finger, but never the next line's. */
export function slopFor({ box }: MenuDish, dishes: MenuDish[], scale: number) {
  const height = box.height * scale + around * 2;
  const gaps = dishes
    .map((other) => other.box)
    .filter(
      (other) =>
        other !== box && other.left < box.left + box.width && box.left < other.left + other.width,
    )
    .map((other) => Math.max(other.top - box.top - box.height, box.top - other.top - other.height))
    .map((gap) => gap * scale - around * 2);
  return Math.max(0, Math.min((44 - height) / 2, Math.min(...gaps) / 2));
}

function Scan({
  uri,
  menu,
  room,
  onAdd,
  onClose,
}: Props & { uri: string; menu: Menu; onClose: () => void }) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const [picked, setPicked] = useState<MenuDish[]>([]);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const scale = Math.min(area.width / menu.width, area.height / menu.height);
  const isFull = picked.length >= room;
  const total = picked.every(({ pence }) => pence !== undefined)
    ? picked.reduce((sum, { pence }) => sum + pence!, 0)
    : undefined;
  const toggle = (dish: MenuDish) =>
    setPicked((current) =>
      current.includes(dish) ? current.filter((one) => one !== dish) : [...current, dish],
    );

  return (
    <View
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
      // The clock is drawn for the look, so what is behind it has to follow the look too.
      style={{ flex: 1, backgroundColor: colours.background }}
    >
      <View
        testID="menu"
        style={{ flex: 1, marginTop: insets.top }}
        onLayout={({ nativeEvent: { layout } }) =>
          setArea({ width: layout.width, height: layout.height })
        }
      >
        {scale > 0 ? (
          <ScrollView
            maximumZoomScale={5}
            minimumZoomScale={1}
            centerContent
            contentInsetAdjustmentBehavior="never"
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              width: menu.width * scale,
              height: menu.height * scale,
            }}
          >
            <Image source={{ uri }} style={StyleSheet.absoluteFill} />
            {menu.dishes.map((dish, index) => {
              const isPicked = picked.includes(dish);
              const { box } = dish;
              return (
                <Pressable
                  // A menu can say the same thing twice, and its lines never move.
                  key={index}
                  accessibilityRole="button"
                  accessibilityLabel={
                    dish.pence === undefined ? dish.name : `${dish.name}, ${toPounds(dish.pence)}`
                  }
                  accessibilityState={{ selected: isPicked, disabled: isFull && !isPicked }}
                  disabled={isFull && !isPicked}
                  hitSlop={slopFor(dish, menu.dishes, scale)}
                  onPress={() => toggle(dish)}
                  style={({ pressed }) => [
                    styles.dish,
                    {
                      left: box.left * scale - 5,
                      top: box.top * scale - around,
                      width: box.width * scale + 10,
                      height: box.height * scale + around * 2,
                      transform: [{ rotate: `${menu.tilt}rad` }],
                    },
                    isPicked || pressed ? styles.picked : undefined,
                  ]}
                />
              );
            })}
          </ScrollView>
        ) : null}
        <View style={styles.close}>
          <PictureButton label="Close" onPress={onClose}>
            <X size={22} color={onPicture.ink} />
          </PictureButton>
        </View>
      </View>
      <View
        style={[
          styles.panel,
          { backgroundColor: colours.background, paddingBottom: Math.max(insets.bottom, 20) },
        ]}
      >
        <View style={styles.title}>
          <Text accessibilityRole="header" weight={600} size={22} style={{ flexShrink: 1 }}>
            {isFull ? "That’s the most a visit can have" : "Tap what you had"}
          </Text>
          {picked.length > 0 && total !== undefined ? (
            <Text weight={600}>{`Total ${toPounds(total)}`}</Text>
          ) : null}
        </View>
        {/* One height for both, so that the menu doesn't move under a finger. */}
        <View style={styles.middle}>
          {picked.length === 0 ? (
            <Text size={15} colour={colours.muted}>
              Your iPhone reads the menu. The picture isn’t kept or sent.
            </Text>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chips}
              contentContainerStyle={{ gap: 9, paddingHorizontal: 20 }}
            >
              {picked.map((dish) => (
                <DishChip
                  key={menu.dishes.indexOf(dish)}
                  name={dish.name}
                  isPicked
                  onPress={() => toggle(dish)}
                />
              ))}
            </ScrollView>
          )}
        </View>
        <Button
          label={
            picked.length === 0 ? "Add dishes" : `Add ${countOf(picked.length, "dish", "dishes")}`
          }
          tone={picked.length > 0 ? "accent" : "card"}
          disabled={picked.length === 0}
          onPress={() =>
            onAdd(
              picked.map(({ name }) => name),
              total,
            )
          }
          style={{ borderRadius: 18 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  dish: { position: "absolute", borderRadius: 8, borderWidth: 2, borderColor: "transparent" },
  picked: { borderColor: onPicture.blue, backgroundColor: "rgba(59, 76, 192, 0.25)" },
  close: { position: "absolute", top: 8, left: 16 },
  panel: {
    marginTop: -24,
    paddingTop: 22,
    paddingHorizontal: 20,
    gap: 16,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
  },
  title: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  middle: { minHeight: 48, justifyContent: "center" },
  chips: { marginHorizontal: -20, flexGrow: 0 },
});
