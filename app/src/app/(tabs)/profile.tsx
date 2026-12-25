import { useRouter } from "expo-router";
import { SlidersHorizontal, UserRound } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { profilePhotoUri, useProfile } from "../../account";
import type { Group } from "../../list-places";
import { peopleYouKnow } from "../../lists";
import { useStatus } from "../../outbox";
import { countOf, photosOf, usePlaces, useTotals } from "../../places";
import { onPicture, useTheme } from "../../theme";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { Favourites } from "../../ui/favourites";
import { useFreshLists } from "../../ui/fresh-lists";
import { ListCard } from "../../ui/list-card";
import { MemberFace } from "../../ui/member-face";
import { Photo } from "../../ui/photo";
import { TextButton } from "../../ui/place-search";
import { ProfileTop, useProfileHeight } from "../../ui/profile-top";
import { PictureButton, StatusBarOverPicture, usePastPicture } from "../../ui/rim";
import { suspensions } from "../../ui/suspension";
import { Text } from "../../ui/text";
import { openUpdate, useIsTooOld } from "../../version";

/** The person holding the phone: their favourites, their lists and who they share them with. */
export default function ProfileScreen() {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const profile = useProfile();
  const { places, visits } = useTotals();
  // The best place that has one.
  const pictured = usePlaces().find((place) => photosOf(place).length > 0);
  const photo = pictured && photosOf(pictured)[0];
  const { isPast, onScroll } = usePastPicture(useProfileHeight());

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        <ProfileTop
          name={profile ? (profile.name ?? "Your profile") : "You’re not signed in"}
          text={
            profile
              ? `${countOf(places, "place")}, ${countOf(visits, "visit")}`
              : "Your diary is only on this phone."
          }
          photo={
            photo ? <Photo name={photo} kind={pictured?.kind} style={{ flex: 1 }} /> : undefined
          }
          face={
            profile ? (
              <Face name={profile.name ?? ""} photo={profilePhotoUri()} size={76} isMe />
            ) : (
              <View style={styles.nobody}>
                <UserRound size={38} color={colours.muted} />
              </View>
            )
          }
          onFace={profile ? () => router.push("/name") : undefined}
        />
        <View style={styles.body}>
          {profile?.suspended ? <Card {...suspensions[profile.suspended]} /> : null}
          {profile ? <NotSaved /> : null}
          {profile ? <NotShown /> : null}
          {profile ? null : (
            <Button
              label="Sign in or create an account"
              maxFontSizeMultiplier={1.3}
              onPress={() => router.push("/sign-in")}
              style={{ borderRadius: 18 }}
            />
          )}
          <Part title="Your favourites">
            <Favourites />
          </Part>
          {profile ? <Lists me={profile.id} /> : null}
        </View>
      </ScrollView>
      <View style={{ position: "absolute", right: 16, top: insets.top + 4 }}>
        <PictureButton label="Settings" onPress={() => router.push("/settings")}>
          <SlidersHorizontal size={21} color={onPicture.ink} />
        </PictureButton>
      </View>
    </View>
  );
}

/** Only when the account is full, or saving has stopped for days. Less than that mends itself. */
function NotSaved() {
  const { stuck, full } = useStatus();
  // Settings already says what to do about that.
  const isTooOld = useIsTooOld();
  if (isTooOld || !(full || stuck)) return null;
  return <Card {...(full ? whenFull[full] : whenStuck(stuck?.newVisits))} />;
}

/** Something about the account that the person should know. */
function Card({ title, words }: { title: string; words: string }) {
  const { colours } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colours.card }]}>
      <Text accessibilityRole="header" weight={600} size={17}>
        {title}
      </Text>
      <Text colour={colours.muted} size={15} style={{ lineHeight: 22 }}>
        {words}
      </Text>
    </View>
  );
}

/** While the account has something that only a newer version of the app can read. */
function NotShown() {
  const { colours } = useTheme();
  const { visits, wants } = useStatus().unread;
  const count = visits + wants;
  if (count === 0) return null;
  const what = [
    visits > 0 && countOf(visits, "visit"),
    wants > 0 && countOf(wants, "place to try", "places to try"),
  ]
    .filter(Boolean)
    .join(" and ");
  return (
    <View style={[styles.card, { backgroundColor: colours.card }]}>
      <Text accessibilityRole="header" weight={600} size={17}>
        {`${what} ${count === 1 ? "needs" : "need"} a newer version of TasteDiary`}
      </Text>
      <Text colour={colours.muted} size={15} style={{ lineHeight: 22 }}>
        {count === 1
          ? "It’s safe in your account, and will show here once you update."
          : "They’re safe in your account, and will show here once you update."}
      </Text>
      <Button
        label="Update"
        onPress={() => void openUpdate()}
        style={{ borderRadius: 18, marginTop: 6 }}
      />
    </View>
  );
}

const whenFull = {
  visits: {
    title: "Your account is full",
    words:
      "Your newest visits and places to try aren’t backed up, so you’d lose them if you lost this phone. Delete some you don’t need to make room.",
  },
  photos: {
    title: "No room for more photos",
    words:
      "Your account can hold 5,000. Your visits are still backed up, but your newest photos aren’t. Delete some you don’t need to make room.",
  },
};

function whenStuck(newVisits?: number) {
  const isOne = newVisits === 1;
  const what = isOne
    ? "Your last visit isn’t"
    : newVisits
      ? `Your last ${newVisits} visits aren’t`
      : "Your latest changes aren’t";
  const then = isOne ? "it’ll back up by itself" : "they’ll back up by themselves";
  return {
    title: "Not backed up yet",
    words: `${what} backed up. Keep TasteDiary open with a good connection, and ${then}.`,
  };
}

function Lists({ me }: { me: string }) {
  const { colours } = useTheme();
  const router = useRouter();
  // Without signal, these are the lists as the phone last saw them.
  const { lists, invitations, asking } = useFreshLists();
  const people = peopleYouKnow("", { lists });
  const everyone: Group = { listId: "", me, people };
  return (
    <>
      <Part
        title="Your lists"
        action={
          <TextButton
            label="See all"
            accessibilityLabel="See all your lists"
            onPress={() => router.navigate("/lists")}
          />
        }
      >
        {lists.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -20 }}
            contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }}
          >
            {lists.map((list) => (
              <ListCard key={list.id} list={list} />
            ))}
          </ScrollView>
        ) : (
          <Text colour={colours.muted} style={{ lineHeight: 24 }}>
            {asking
              ? "Getting your lists…"
              : invitations.length > 0
                ? "You have an invitation waiting. See all your lists to answer it."
                : "Put some of your visits together, for yourself or to share."}
          </Text>
        )}
      </Part>
      {people.length > 0 ? (
        <Part title="You share with">
          <View style={styles.people}>
            {people.map(({ id, name }) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={name}
                accessibilityHint="Opens their profile"
                onPress={() => router.push({ pathname: "/person/[id]", params: { id } })}
                style={({ pressed }) => [styles.person, { opacity: pressed ? 0.8 : 1 }]}
              >
                <MemberFace group={everyone} personId={id} size={56} />
                <Text size={14} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  {name}
                </Text>
              </Pressable>
            ))}
          </View>
        </Part>
      ) : null}
    </>
  );
}

function Part({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: 14 }}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" weight={600} size={20} style={{ flexShrink: 1 }}>
          {title}
        </Text>
        {action}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 12, gap: 26 },
  card: { borderRadius: 22, padding: 18, gap: 6 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  nobody: { width: 76, height: 76, alignItems: "center", justifyContent: "center" },
  people: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  person: { width: 64, alignItems: "center", gap: 6 },
});
