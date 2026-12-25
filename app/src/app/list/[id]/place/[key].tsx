import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { findPlace, groupPlaces } from "../../../../list-places";
import { readListContent } from "../../../../lists";
import { onPicture, useTheme } from "../../../../theme";
import { ListNotice } from "../../../../ui/list-notice";
import { PictureButton } from "../../../../ui/rim";
import { useSharedList } from "../../../../ui/shared-list";
import { SharedPlaceDetails } from "../../../../ui/shared-place-details";
import { Text } from "../../../../ui/text";

/** A place in a shared list: everyone's scores, their visits, and what was said about them. */
export default function SharedPlaceScreen() {
  const { id, key, about } = useLocalSearchParams<{
    id: string;
    key: string;
    about?: string;
  }>();
  const { content, places, group, problem, isGone, refresh } = useSharedList(id);
  const [isLeaving, setIsLeaving] = useState(false);
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const place = findPlace(places, key);

  // A link can open this screen with nothing behind it, so Back needs somewhere to go.
  const goBack = () =>
    router.canGoBack() ? router.back() : router.replace({ pathname: "/list/[id]", params: { id } });
  // The list itself says that it's gone.
  useEffect(() => {
    if (isGone) router.dismissTo({ pathname: "/list/[id]", params: { id } });
  }, [isGone, router, id]);

  const afterTakingOut = () => {
    if (findPlace(groupPlaces(readListContent(id)?.entries ?? []), key)) return;
    setIsLeaving(true);
    goBack();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      {place ? (
        <SharedPlaceDetails
          group={group}
          place={place}
          problem={problem}
          onRetry={() => void refresh()}
          onTakenOut={afterTakingOut}
          startsAt={about}
        />
      ) : isLeaving || isGone ? null : (
        <View style={{ flex: 1, paddingTop: insets.top + 64 }}>
          {content ? (
            <Text accessibilityRole="header" weight={700} size={24} style={{ padding: 20 }}>
              This place isn’t in the list any more
            </Text>
          ) : problem ? (
            <ListNotice problem={problem} onRetry={() => void refresh()} />
          ) : (
            <ActivityIndicator accessibilityLabel="Opening the place" color={colours.muted} />
          )}
        </View>
      )}
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton label="Back" onPress={goBack}>
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
    </View>
  );
}
