import {
  type ImagePickerOptions,
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
  UIImagePickerPreferredAssetRepresentationMode as Representation,
} from "expo-image-picker";
import { Plus, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { clearOriginals, deletePhoto, maxPhotos, preparePhoto } from "../photos";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Text } from "./text";

type Problem = "camera-off" | "failed";

/** Photos added to a visit that isn't saved yet. Their files are deleted when the screen closes. */
export function useDraftPhotos() {
  const [photos, setPhotos] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const files = useRef(new Set<string>());
  const open = useRef(true);

  useEffect(() => {
    open.current = true;
    const drafts = files.current;
    return () => {
      open.current = false;
      drafts.forEach(deletePhoto);
      drafts.clear();
    };
  }, []);

  const add = async (from: "camera" | "library") => {
    setProblem(undefined);
    setAdding(true);
    try {
      if (from === "camera" && !(await requestCameraPermissionsAsync()).granted) {
        setProblem("camera-off");
        return;
      }
      const room = maxPhotos - photos.length;
      const options: ImagePickerOptions = {
        mediaTypes: "images",
        // Skips a needless conversion, because each photo is made again anyway.
        preferredAssetRepresentationMode: Representation.Current,
      };
      const { assets } =
        from === "camera"
          ? await launchCameraAsync(options)
          : await launchImageLibraryAsync({
              ...options,
              allowsMultipleSelection: true,
              orderedSelection: true,
              selectionLimit: room,
            });
      // Every original goes through here, even after the screen closes, so that each one is deleted.
      for (const [index, { uri }] of (assets ?? []).entries()) {
        if (!open.current || index >= room) {
          deletePhoto(uri);
          continue;
        }
        try {
          const prepared = await preparePhoto(uri);
          if (open.current) {
            files.current.add(prepared);
            setPhotos((current) => [...current, prepared]);
          } else {
            deletePhoto(prepared);
          }
        } catch (error) {
          console.error(error);
          setProblem("failed");
        }
      }
    } catch (error) {
      console.error(error);
      clearOriginals();
      setProblem("failed");
    } finally {
      setAdding(false);
    }
  };

  const remove = (uri: string) => {
    files.current.delete(uri);
    deletePhoto(uri);
    setPhotos((current) => current.filter((photo) => photo !== uri));
  };

  return { photos, adding, problem, add, remove };
}

export function PhotoPicker({
  photos,
  adding,
  problem,
  add,
  remove,
}: ReturnType<typeof useDraftPhotos>) {
  const { colours, isDark } = useTheme();
  const choose = () =>
    Alert.alert(
      "Add photos",
      undefined,
      [
        { text: "Take a photo", onPress: () => void add("camera") },
        { text: "Choose from library", onPress: () => void add("library") },
        { text: "Cancel", style: "cancel" },
      ],
      { cancelable: true, userInterfaceStyle: isDark ? "dark" : "light" },
    );
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.tiles}>
        {photos.map((uri, index) => (
          <View key={uri}>
            <Image
              source={{ uri }}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Photo ${index + 1}`}
              style={[styles.tile, { backgroundColor: colours.card }]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove photo ${index + 1}`}
              onPress={() => remove(uri)}
              style={styles.remove}
            >
              <View style={[styles.removeMark, { backgroundColor: colours.float }]}>
                <X size={16} color={colours.ink} strokeWidth={2.5} />
              </View>
            </Pressable>
          </View>
        ))}
        {photos.length < maxPhotos ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add photos"
            accessibilityState={{ disabled: adding, busy: adding }}
            disabled={adding}
            onPress={choose}
            style={({ pressed }) => [
              styles.tile,
              styles.add,
              { borderColor: colours.muted, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            {adding ? (
              <ActivityIndicator color={colours.ink} />
            ) : (
              <>
                <Plus size={24} color={colours.ink} />
                <Text weight={600} size={15}>
                  Add
                </Text>
              </>
            )}
          </Pressable>
        ) : null}
      </View>
      {problem ? (
        <Text accessibilityLiveRegion="polite" size={15}>
          {problem === "camera-off"
            ? "TasteDiary isn’t allowed to use the camera. You can turn it on in Settings, or choose from your library instead."
            : "Some photos couldn’t be added. Try again, or choose different ones."}
        </Text>
      ) : null}
      {problem === "camera-off" ? (
        <Button
          label="Open Settings"
          tone="card"
          height={44}
          style={{ alignSelf: "flex-start" }}
          onPress={() => void Linking.openSettings()}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { width: 96, height: 96, borderRadius: 22 },
  add: {
    borderWidth: 2,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  // The touch area is bigger than the mark.
  remove: { position: "absolute", top: 0, right: 0, width: 44, height: 44, padding: 6 },
  removeMark: {
    width: 26,
    height: 26,
    borderRadius: 13,
    marginLeft: "auto",
    alignItems: "center",
    justifyContent: "center",
  },
});
