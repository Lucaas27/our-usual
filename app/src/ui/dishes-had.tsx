import { StyleSheet, View } from "react-native";
import { beforeLine, type DishHad, dishesAt } from "../dish-ratings";
import { countOf, type Place } from "../places";
import { useTheme } from "../theme";
import { RatingMark } from "./rating-mark";
import { Text } from "./text";

/** Every dish that was rated shows, but only this many of the others. */
const mostOthers = 8;

/** What to order again at a place, what not to, and what else you had. The latest rating decides. */
export function DishesHad({ place }: { place: Place }) {
  const dishes = dishesAt(place);
  const loved = dishes.filter(({ rating }) => rating === "loved");
  const notAgain = dishes.filter(({ rating }) => rating === "not-again");
  const others = dishes.filter((dish) => !loved.includes(dish) && !notAgain.includes(dish));
  if (dishes.every(({ rating }) => !rating)) {
    // One visit says it all by itself.
    return dishes.length > 0 && place.visits.length > 1 ? (
      <Ordered dishes={dishes.slice(0, mostOthers)} />
    ) : null;
  }
  return (
    <>
      <Group title="Order again" dishes={loved} />
      <Group title="Not again" dishes={notAgain} />
      <Group title="Also had" dishes={others.slice(0, mostOthers)} />
    </>
  );
}

function Group({ title, dishes }: { title: string; dishes: DishHad[] }) {
  const { colours } = useTheme();
  if (dishes.length === 0) return null;
  return (
    <View style={{ gap: 10 }}>
      <Title>{title}</Title>
      <View style={[styles.group, { backgroundColor: colours.card }]}>
        {dishes.map(({ name, times, rating, before }) => {
          const often = countOf(times, "time");
          const earlier = beforeLine(before);
          return (
            <View
              key={name}
              accessible
              accessibilityLabel={[name, often, earlier].filter(Boolean).join(", ")}
              style={styles.row}
            >
              <View style={styles.mark}>
                {rating ? <RatingMark rating={rating} size={20} colour={colours.accent} /> : null}
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text weight={600} size={17}>
                  {name}
                </Text>
                {earlier ? (
                  <Text size={14} colour={colours.muted}>
                    {earlier}
                  </Text>
                ) : null}
              </View>
              {times > 1 ? (
                <Text size={15} colour={colours.muted}>
                  {often}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Before anything was rated: the dishes, and how often. */
function Ordered({ dishes }: { dishes: DishHad[] }) {
  const { colours } = useTheme();
  return (
    <View style={{ gap: 12 }}>
      <Title>What you ordered</Title>
      <View style={styles.dishes}>
        {dishes.map(({ name, times }, index) => {
          // The usual, once there is one.
          const isTop = index === 0 && times > 1;
          const colour = isTop ? colours.onAccent : colours.ink;
          return (
            <View
              key={name}
              accessible
              accessibilityLabel={`${name}, ${countOf(times, "time")}`}
              style={[styles.dish, { backgroundColor: isTop ? colours.accent : colours.card }]}
            >
              <Text weight={600} size={15} colour={colour} style={{ flexShrink: 1 }}>
                {name}
              </Text>
              <Text weight={500} size={15} colour={colour} style={{ opacity: 0.75 }}>
                {times}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const Title = ({ children }: { children: string }) => (
  <Text accessibilityRole="header" weight={600} size={20}>
    {children}
  </Text>
);

const styles = StyleSheet.create({
  group: { borderRadius: 18, paddingVertical: 6 },
  row: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  mark: { width: 22, alignItems: "center" },
  dishes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dish: {
    minHeight: 38,
    maxWidth: "100%",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
});
