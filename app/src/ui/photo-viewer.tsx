import { X } from "lucide-react-native";
import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import type { Group } from "../list-places";
import { onPicture } from "../theme";
import { PictureButton } from "./rim";
import { type Shot, sourceOf } from "./shared-photo";
import { Text } from "./text";

/** Past this, only the count above says which one it is. */
const mostDots = 12;

type Props = {
  group: Group;
  shots: Shot[];
  /** The one to open on. */
  first: Shot;
  title: string;
  /** Whose it is, and from when. */
  captionOf: (shot: Shot) => string;
  onClose: () => void;
};

/** Photos from a shared list, whole and one at a time. Swipe for the next, and pinch to look closer. */
export function PhotoViewer(props: Props) {
  return (
    <Modal animationType="fade" statusBarTranslucent onRequestClose={props.onClose}>
      <SafeAreaProvider>
        <Photos {...props} />
      </SafeAreaProvider>
    </Modal>
  );
}

function Photos({ group, shots, first, title, captionOf, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const start = Math.max(
    0,
    shots.findIndex(({ id, photo }) => id === first.id && photo === first.photo),
  );
  const [index, setIndex] = useState(start);
  const shot = shots[Math.min(index, shots.length - 1)]!;
  return (
    <View
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
      style={{ flex: 1, backgroundColor: "#0A0C12" }}
    >
      <FlatList
        testID="photos"
        horizontal
        pagingEnabled
        data={shots}
        keyExtractor={({ id, photo }) => `${id} ${photo}`}
        initialScrollIndex={start}
        getItemLayout={(_, at) => ({ length: width, offset: width * at, index: at })}
        // Someone may have many visits here, and only the ones beside this photo are needed.
        initialNumToRender={1}
        windowSize={3}
        showsHorizontalScrollIndicator={false}
        onScroll={({ nativeEvent }) => {
          const at = Math.round(nativeEvent.contentOffset.x / width);
          setIndex(Math.min(shots.length - 1, Math.max(0, at)));
        }}
        scrollEventThrottle={32}
        renderItem={({ item, index: at }) => (
          <WholePhoto
            group={group}
            shot={item}
            label={`Photo ${at + 1} of ${shots.length}, ${captionOf(item)}`}
          />
        )}
      />
      <View pointerEvents="box-none" style={[styles.top, { top: insets.top + 4 }]}>
        <View style={styles.close}>
          <PictureButton label="Close" onPress={onClose}>
            <X size={22} color={onPicture.ink} />
          </PictureButton>
        </View>
        {shots.length > 1 ? (
          <Text weight={600} colour={onPicture.ink} maxFontSizeMultiplier={1.4}>
            {`${index + 1} of ${shots.length}`}
          </Text>
        ) : null}
        <View style={{ width: 44 }} />
      </View>
      <View pointerEvents="none" style={[styles.foot, { paddingBottom: insets.bottom + 16 }]}>
        {shots.length > 1 && shots.length <= mostDots ? (
          <View style={styles.dots}>
            {shots.map(({ id, photo }, at) => (
              <View
                key={`${id} ${photo}`}
                style={[styles.dot, { opacity: at === index ? 1 : 0.4 }]}
              />
            ))}
          </View>
        ) : null}
        <Text weight={600} colour={onPicture.ink} style={styles.words}>
          {title}
        </Text>
        <Text size={15} colour={onPicture.ink} style={styles.words}>
          {captionOf(shot)}
        </Text>
      </View>
    </View>
  );
}

function WholePhoto({ group, shot, label }: { group: Group; shot: Shot; label: string }) {
  const { width, height } = useWindowDimensions();
  const [state, setState] = useState<"loading" | "shown" | "missing">("loading");
  // Kept, because a new one for the same photo would load it again.
  const [source] = useState(() => sourceOf(group, shot));
  return (
    <ScrollView
      maximumZoomScale={4}
      minimumZoomScale={1}
      centerContent
      contentInsetAdjustmentBehavior="never"
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      style={{ width, height }}
    >
      {state === "missing" ? (
        <View style={[styles.middle, { width, height }]}>
          <Text colour={onPicture.ink} style={styles.words}>
            This photo can’t be shown yet. Try again in a while.
          </Text>
        </View>
      ) : (
        <Image
          source={source}
          resizeMode="contain"
          accessible
          accessibilityRole="image"
          accessibilityLabel={label}
          onLoad={() => setState("shown")}
          onError={() => setState("missing")}
          style={{ width, height }}
        />
      )}
      {state === "loading" ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.middle]}>
          <ActivityIndicator color={onPicture.ink} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  top: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  foot: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    gap: 2,
    paddingTop: 14,
    paddingHorizontal: 20,
    // A tall photo reaches behind the words.
    backgroundColor: "rgba(10, 12, 18, 0.6)",
  },
  // Without this the button would sink into the black.
  close: { borderRadius: 22, backgroundColor: "rgba(255, 255, 255, 0.22)" },
  dots: { flexDirection: "row", justifyContent: "center", gap: 7, paddingBottom: 12 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: onPicture.ink },
  words: { textAlign: "center" },
  middle: { alignItems: "center", justifyContent: "center", padding: 40 },
});
