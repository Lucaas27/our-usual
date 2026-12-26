import { Ban, Heart, Meh } from "lucide-react-native";
import type { Rating } from "../dish-ratings";

const icons = { loved: Heart, ok: Meh, "not-again": Ban };

/** The symbol for how a dish was. Its shape says it too, not only its colour. */
export function RatingMark({
  rating,
  size,
  colour,
}: {
  rating: Rating;
  size: number;
  colour: string;
}) {
  const Icon = icons[rating];
  return (
    <Icon
      size={size}
      color={colour}
      strokeWidth={2.25}
      fill={rating === "loved" ? colour : "none"}
    />
  );
}
