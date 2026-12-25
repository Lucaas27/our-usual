import { useRouter } from "expo-router";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import { profilePhotoUri, useProfile } from "../account";
import { type Status, useStatus } from "../outbox";
import { countOf, useTotals } from "../places";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { PhotoWall } from "../ui/photo-wall";
import { RimWithSeat, StatusBarOverPicture } from "../ui/rim";
import { Text } from "../ui/text";
import { useIsTooOld } from "../version";

/** After signing in to an account that was already there: what has come back so far. */
export default function WelcomeScreen() {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const profile = useProfile();
  const status = useStatus();
  const isTooOld = useIsTooOld();
  const { visits, photos } = useTotals();
  const here = photos - status.photosToFetch.size - status.photosMissing.size;
  // One that may never come is no reason to keep waiting.
  const expected = photos - status.photosMissing.size;
  const name = profile?.name;
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={false} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom, 20) }}
      >
        <RimWithSeat
          height={insets.top + 270}
          picture={<PhotoWall />}
          shaded={photos > 0}
          seat={
            here < expected ? (
              <Progress done={here} of={expected} />
            ) : (
              <Face name={name ?? ""} photo={profilePhotoUri()} size={84} isMe />
            )
          }
        />
        <View style={{ flex: 1, gap: 10, paddingHorizontal: 20, paddingTop: 8 }}>
          <Text accessibilityRole="header" weight={600} size={30} style={{ lineHeight: 35 }}>
            {name ? `Welcome back, ${name}` : "Welcome back"}
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            colour={colours.muted}
            style={{ lineHeight: 24, flexGrow: 1 }}
          >
            {isTooOld ? tooOld : describe(status, visits, photos)}
          </Text>
          <Button
            label="Open my diary"
            onPress={() => (router.canGoBack() ? router.dismissTo("/") : router.replace("/"))}
            style={{ borderRadius: 18, marginTop: 24 }}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const tooOld = "This version of the app is too old to bring your diary back. Update it first.";

function describe(
  { state, noSignal, hasReadAll, photosToFetch, photosMissing }: Status,
  visits: number,
  photos: number,
) {
  const coming = photosToFetch.size;
  const missing = photosMissing.size;
  const expected = photos - missing;
  if (state === "behind") {
    if (!noSignal) {
      return "Something went wrong on our side, so some of your diary may be missing. The rest comes back by itself in a while.";
    }
    return "There’s no connection, so some of your diary may be missing. The rest comes back by itself when there’s signal.";
  }
  // Until then, nobody knows how many visits there are.
  if (!hasReadAll) return "Bringing your diary back…";
  if (coming > 0) {
    const all = visits === 1 ? "Your visit is" : `All ${visits} visits are`;
    return `${all} here. Your photos are still arriving, ${expected - coming} of ${expected} so far. You can start using the app.`;
  }
  if (state === "working") return "Bringing your diary back…";
  if (visits === 0) return "There are no visits in your account yet. Log one and it’s saved.";
  if (missing > 0) {
    const lost = missing === 1 ? "1 photo never" : `${missing} photos never`;
    return `Your diary is here: ${countOf(visits, "visit")} and ${countOf(expected, "photo")}. ${lost} reached your account.`;
  }
  return `Everything is here: ${countOf(visits, "visit")} and ${countOf(photos, "photo")}.`;
}

/** How many of the photos have arrived, as a ring that fills. */
function Progress({ done, of }: { done: number; of: number }) {
  const { colours } = useTheme();
  const around = 2 * Math.PI * 38;
  return (
    <View style={{ width: 84, height: 84, alignItems: "center", justifyContent: "center" }}>
      <Svg width={84} height={84} style={{ position: "absolute" }}>
        <Circle cx={42} cy={42} r={38} stroke={colours.saucer} strokeWidth={6} fill="none" />
        <Circle
          cx={42}
          cy={42}
          r={38}
          stroke={colours.accent}
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={[around, around]}
          strokeDashoffset={around * (1 - done / of)}
          transform="rotate(-90 42 42)"
          fill="none"
        />
      </Svg>
      <Text weight={600} size={20} maxFontSizeMultiplier={1}>
        {done}
      </Text>
    </View>
  );
}
