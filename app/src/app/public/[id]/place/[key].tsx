import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { ActivityIndicator, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { findPlace } from "../../../../list-places";
import { onPicture, useTheme } from "../../../../theme";
import { ListNotice } from "../../../../ui/list-notice";
import { ListsNeedAccount } from "../../../../ui/lists-need-account";
import { usePublicList } from "../../../../ui/public-list";
import { PictureButton } from "../../../../ui/rim";
import { SharedPlaceDetails } from "../../../../ui/shared-place-details";
import { Text } from "../../../../ui/text";

/** A place in someone else's public list, where anyone can comment and react. */
export default function PublicPlaceScreen() {
  const { id, key, comments, about } = useLocalSearchParams<{
    id: string;
    key: string;
    comments?: string;
    about?: string;
  }>();
  const { me, list, group, places, problem, isGone, load } = usePublicList(id);
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const place = findPlace(places, key);
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      {me && place ? (
        <SharedPlaceDetails
          group={group}
          place={place}
          problem={problem}
          onRetry={() => void load()}
          startsOpen={comments === "open"}
          startsAt={about}
        />
      ) : (
        <View style={{ flex: 1, paddingTop: insets.top + 64 }}>
          {!me ? (
            <View style={{ marginHorizontal: 20 }}>
              <ListsNeedAccount />
            </View>
          ) : isGone || list ? (
            <Text accessibilityRole="header" weight={700} size={24} style={{ padding: 20 }}>
              {isGone ? "This list isn’t public any more" : "This place isn’t in the list any more"}
            </Text>
          ) : problem ? (
            <ListNotice problem={problem} onRetry={() => void load()} />
          ) : (
            <ActivityIndicator accessibilityLabel="Opening the place" color={colours.muted} />
          )}
        </View>
      )}
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton
          label="Back"
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace({ pathname: "/public/[id]", params: { id } })
          }
        >
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
    </View>
  );
}
