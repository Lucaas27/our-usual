import { ChevronDown, X } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apacheLicence } from "../apache-licence";
import { openLink } from "../link";
import { useTheme } from "../theme";
import { RoundButton } from "./button";
import { Text } from "./text";

/** Everything the app must credit. `docs/place-data.md` says what the places need. */
export function Credits({ onClose }: { onClose: () => void }) {
  const [showLicence, setShowLicence] = useState(false);
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const top = Platform.OS === "ios" ? 20 : insets.top + 12;
  return (
    <ScrollView
      style={{ backgroundColor: colours.background }}
      contentContainerStyle={{
        paddingTop: top,
        paddingHorizontal: 20,
        paddingBottom: insets.bottom + 24,
        gap: 28,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text accessibilityRole="header" weight={700} size={28}>
          Credits
        </Text>
        <RoundButton label="Close credits" icon={X} onPress={onClose} />
      </View>

      <Section title="Places">
        <Text>Places from Overture Maps Foundation, overturemaps.org.</Text>
        <Text>
          Includes data from Meta, BrightQuery, Microsoft, Uberall, PinMeTo, DAC, Krick, RenderSEO,
          Birdeye, OpenTravel Alliance and AllThePlaces.
        </Text>
        <Text>
          Includes data from Foursquare: Copyright 2024 Foursquare Labs, Inc. All rights reserved.
        </Text>
        <Text>
          TasteDiary changed this data: it kept only UK food and drink places, shortened their
          addresses and sorted them into its own kinds.
        </Text>
        <CreditLink
          label="Overture’s list of sources"
          url="https://docs.overturemaps.org/attribution/"
        />
        <CreditLink
          label="Foursquare’s notice"
          url="https://opensource.foursquare.com/places-notice-txt/"
        />
        <CreditLink label="CDLA Permissive 2.0 licence" url="https://cdla.dev/permissive-2-0/" />
        <CreditLink label="Apache 2.0 licence" url="https://www.apache.org/licenses/LICENSE-2.0" />
        <CreditLink
          label="CC0 1.0, for AllThePlaces"
          url="https://creativecommons.org/publicdomain/zero/1.0/"
        />
      </Section>

      <Section title="Towns and postcodes">
        <Text>Towns and postcodes from GeoNames, geonames.org.</Text>
        <Text>Contains OS data © Crown Copyright and database rights 2026.</Text>
        <Text>Contains Royal Mail data © Royal Mail copyright and database right 2026.</Text>
        <Text>
          TasteDiary changed this data: it kept only UK towns, areas and postcodes, rounded where
          they are, and shortened the names of their counties.
        </Text>
        <CreditLink label="GeoNames" url="https://www.geonames.org/" />
        <CreditLink
          label="Creative Commons Attribution 4.0 licence"
          url="https://creativecommons.org/licenses/by/4.0/"
        />
        <CreditLink
          label="Open Government Licence 3.0, for OS data"
          url="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"
        />
      </Section>

      <Section title="Map">
        <Text>Map from OpenFreeMap, © OpenMapTiles, with data from OpenStreetMap.</Text>
        <Text>
          Map data © OpenStreetMap contributors, available under the Open Database Licence.
        </Text>
        <CreditLink label="OpenFreeMap" url="https://openfreemap.org" />
        <CreditLink label="OpenMapTiles" url="https://www.openmaptiles.org/" />
        <CreditLink label="OpenStreetMap copyright" url="https://www.openstreetmap.org/copyright" />
      </Section>

      <Section title="Apache 2.0 licence">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showLicence }}
          onPress={() => setShowLicence(!showLicence)}
          style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}
        >
          <Text weight={600} colour={colours.accent} style={{ flex: 1 }}>
            {showLicence ? "Hide the full licence" : "Read the full licence here"}
          </Text>
          <ChevronDown
            size={20}
            color={colours.accent}
            style={{ transform: [{ rotate: showLicence ? "180deg" : "0deg" }] }}
          />
        </Pressable>
        {showLicence ? (
          <Text size={14} colour={colours.muted}>
            {apacheLicence}
          </Text>
        ) : null}
      </Section>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" weight={600} size={20}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function CreditLink({ label, url }: { label: string; url: string }) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => void openLink(url)}
      style={{ minHeight: 44, justifyContent: "center" }}
    >
      <Text weight={600} colour={colours.accent}>
        {label}
      </Text>
    </Pressable>
  );
}
