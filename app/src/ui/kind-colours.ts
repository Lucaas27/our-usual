import type { Kind } from "../places";

/**
 * Told apart by people who are colour blind too, on dark and on light. Always with the kind's icon or
 * name beside it, because pink and amber are faint on white.
 */
export const kindColours: Record<Kind, string> = {
  Coffee: "#0B8A6F",
  Restaurant: "#C8402F",
  "Pub or bar": "#D178B8",
  Bakery: "#C98A2B",
  Takeaway: "#3565C8",
};
