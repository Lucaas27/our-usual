import { useRouter } from "expo-router";
import { ChevronLeft, Share as ShareIcon } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CopyProblem, restoreCopy, saveCopy, useCopyStatus } from "../backup";
import { countOf, dateName, photosOf, usePlaces } from "../places";
import { onPicture, useTheme } from "../theme";
import { Button } from "../ui/button";
import { Photo } from "../ui/photo";
import {
  PictureButton,
  PictureTitle,
  Rim,
  Saucers,
  StatusBarOverPicture,
  usePastPicture,
} from "../ui/rim";
import { Text } from "../ui/text";

export default function YourDataScreen() {
  const [busy, setBusy] = useState<"saving" | "restoring">();
  const [result, setResult] = useState<string>();
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const status = useCopyStatus();
  const height = insets.top + 250;
  const { isPast, onScroll } = usePastPicture(height);
  const { title, text } = describe(status);
  // Two rows of three, so a few photos would leave holes.
  const photos = usePlaces().flatMap(photosOf).slice(0, 6);
  const hasPhotos = photos.length === 6;

  const run = async (kind: "saving" | "restoring", work: () => Promise<string | undefined>) => {
    setBusy(kind);
    setResult(undefined);
    try {
      setResult(await work());
    } catch (error) {
      console.error(error);
      setResult(explain(kind, error));
    } finally {
      setBusy(undefined);
    }
  };
  const save = () =>
    run("saving", async () => ((await saveCopy()) ? "Copy saved." : "No copy was saved."));
  const restore = () =>
    run("restoring", async () => {
      const added = await restoreCopy();
      return added && describeAdded(added);
    });

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      >
        <Rim
          height={height}
          shaded={hasPhotos}
          picture={
            hasPhotos ? (
              <View style={styles.photos}>
                {photos.map((name) => (
                  <Photo key={name} name={name} style={styles.photo} />
                ))}
              </View>
            ) : (
              <Saucers />
            )
          }
        >
          <PictureTitle
            title="Your data"
            text={[
              countOf(status.places, "place"),
              countOf(status.visits, "visit"),
              countOf(status.photos, "photo"),
            ].join(", ")}
          />
        </Rim>
        <View style={styles.body}>
          <View style={{ gap: 8 }}>
            <Text accessibilityRole="header" weight={600} size={24}>
              {title}
            </Text>
            <Text colour={colours.muted} style={{ lineHeight: 23 }}>
              {text}
            </Text>
          </View>
          <View style={{ gap: 8 }}>
            <Button
              label={busy === "saving" ? "Making your copy…" : "Save a copy"}
              icon={ShareIcon}
              disabled={busy !== undefined || status.isEmpty}
              onPress={() => void save()}
              style={{ borderRadius: 18 }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy !== undefined }}
              disabled={busy !== undefined}
              onPress={() => void restore()}
              style={[styles.restore, { opacity: busy ? 0.5 : 1 }]}
            >
              <Text weight={600} size={17}>
                {busy === "restoring" ? "Adding what’s missing…" : "Restore from a copy"}
              </Text>
            </Pressable>
            <Text size={15} colour={colours.muted} style={{ textAlign: "center" }}>
              Adds what’s missing. Never deletes a visit.
            </Text>
          </View>
          {result ? (
            <Text accessibilityRole="alert" weight={600} style={{ textAlign: "center" }}>
              {result}
            </Text>
          ) : null}
          <Text size={15} colour={colours.muted} style={{ lineHeight: 21 }}>
            A copy holds everything, including your notes and the names of who you were with. Keep
            it somewhere private.
          </Text>
        </View>
      </ScrollView>
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        >
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
    </View>
  );
}

function describe({ isEmpty, visits, notCopied, lastSaved }: ReturnType<typeof useCopyStatus>): {
  title: string;
  text: string;
} {
  if (isEmpty) {
    return {
      title: "Nothing to copy yet",
      text: "If you have a copy from another phone, restore it here.",
    };
  }
  if (notCopied === 0 && visits > 0) {
    return {
      title: "Every visit is in a copy",
      text: lastSaved
        ? `You last saved one ${onDay(lastSaved)}. Save another when you’ve logged more.`
        : "They came from the copy you restored. Keep it safe.",
    };
  }
  if (!lastSaved) {
    return {
      title: "You haven’t saved a copy yet",
      text: "If you lose this phone, a copy brings everything back. Keep it in iCloud Drive or another safe place.",
    };
  }
  if (visits === 0) {
    return { title: "No visits yet", text: `You last saved a copy ${onDay(lastSaved)}.` };
  }
  return {
    title:
      notCopied === 1
        ? "1 visit isn’t in your last copy"
        : `${notCopied} visits aren’t in your last copy`,
    text: `You last saved one ${onDay(lastSaved)}. Save another to keep ${notCopied === 1 ? "it" : "them"} safe.`,
  };
}

function onDay(day: string) {
  const name = dateName(day);
  return name === "today" || name === "yesterday" ? name : `on ${name}`;
}

function describeAdded({
  visits,
  wants,
  moved,
  lostPhotos,
}: NonNullable<Awaited<ReturnType<typeof restoreCopy>>>) {
  const added = [
    visits > 0 ? countOf(visits, "visit") : undefined,
    wants > 0 ? `${countOf(wants, "place")} to try` : undefined,
  ].filter(Boolean);
  const been = moved > 0 ? ` ${countOf(moved, "place")} moved to Been.` : "";
  const lost = lostPhotos > 0 ? ` ${countOf(lostPhotos, "photo")} couldn’t be read.` : "";
  return added.length > 0
    ? `Added ${added.join(" and ")}.${been}${lost}`
    : "Nothing was missing. Everything in that copy is already here.";
}

function explain(kind: "saving" | "restoring", error: unknown) {
  if (kind === "saving")
    return "That copy didn’t save. Check your phone has space, then try again.";
  if (error instanceof CopyProblem) {
    return error.reason === "newer"
      ? "That copy comes from a newer TasteDiary. Update the app, then try again."
      : "That file isn’t a TasteDiary copy, or it’s damaged. Nothing was changed.";
  }
  return "That didn’t work, and nothing was changed. Check your phone has space, then try again.";
}

const styles = StyleSheet.create({
  photos: { flex: 1, flexDirection: "row", flexWrap: "wrap" },
  photo: { width: "33.33%", height: "50%" },
  body: { paddingHorizontal: 20, paddingTop: 28, gap: 26 },
  restore: { minHeight: 48, alignItems: "center", justifyContent: "center" },
});
