import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { removeWant, type Want } from "../places";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { PlaceActions } from "./place-actions";
import { Text } from "./text";
import { WantMark } from "./want-mark";

/** The page of a place you haven't been to yet. */
export function WantDetails({ want, onRemoved }: { want: Want; onRemoved: () => void }) {
  const { colours } = useTheme();

  const remove = () => {
    try {
      removeWant(want.id);
    } catch (error) {
      console.error(error);
      Alert.alert("That didn’t work", `${want.name} is still on your list, so try again.`);
      return;
    }
    onRemoved();
  };

  const confirm = () =>
    Alert.alert(`Remove ${want.name}?`, "It will be taken off your want to try list.", [
      { text: "Keep it", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: remove },
    ]);

  return (
    <>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <Drawing kind={want.kind} style={{ height: 322 }} />
        <View style={[styles.sheet, { backgroundColor: colours.background }]}>
          <View style={{ gap: 5 }}>
            <Text accessibilityRole="header" weight={700} size={30}>
              {want.name}
            </Text>
            <Text colour={colours.muted}>{want.kind}</Text>
            {want.address ? <Text colour={colours.muted}>{want.address}</Text> : null}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <WantMark />
            <Text weight={600} size={17}>
              On your want to try list
            </Text>
          </View>
          {want.note ? <Text>{want.note}</Text> : null}
          <Pressable accessibilityRole="button" onPress={confirm} style={styles.remove}>
            <Text weight={600} colour={colours.muted}>
              Remove from want to try
            </Text>
          </Pressable>
        </View>
      </ScrollView>
      <PlaceActions place={want} />
    </>
  );
}

const styles = StyleSheet.create({
  sheet: {
    marginTop: -28,
    paddingTop: 26,
    paddingHorizontal: 20,
    gap: 20,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
  },
  remove: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});
