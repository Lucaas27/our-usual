import type { OverturePlace } from "../src/place.ts";

let made = 0;

export const place = (changes: Partial<OverturePlace> = {}): OverturePlace => ({
  id: `made-up-${++made}`,
  name: "Test Café",
  categories: ["food_and_drink", "casual_eatery", "cafe"],
  street: "1 Example Street",
  town: "Manchester",
  postcode: "M1 1AA",
  longitude: -2.2374,
  latitude: 53.4809,
  confidence: 0.9,
  ...changes,
});
