import { toMenu } from "../src/menu";

/** What an iPhone's reader made of a made-up menu that was turned by 2.5 degrees. */
const turned: [string, number, number, number, number][] = [
  ["Noodle Arch", 392, 429, 382, 70],
  ["Pork gyoza (5)", 129, 615, 221, 47],
  ["Pan fried, with chilli oil", 131, 650, 240, 38],
  ["Edamame (v)", 134, 696, 208, 38],
  ["Karaage", 137, 762, 125, 31],
  ["RAMEN", 141, 824, 150, 33],
  ["TONKOTSU RAMEN 820 kcal", 140, 878, 466, 51],
  ["12. Spicy miso ramen", 146, 973, 321, 38],
  ["Shoyu ramen ........ 12.5", 148, 1025, 354, 41],
  ["Crème brûlée", 152, 1079, 206, 33],
  ["House red, glass / bottle", 153, 1125, 370, 47],
  ["Iced tea", 155, 1191, 124, 30],
  ["6.5", 1002, 586, 53, 41],
  ["E4", 1011, 667, 49, 39],
  ["7", 1039, 723, 23, 32],
  ["13.50", 976, 860, 93, 42],
  ["£13", 1009, 939, 63, 40],
  ["6.00", 999, 1046, 84, 37],
  ["5.5 / 24", 955, 1101, 124, 40],
  ["3.5", 1027, 1160, 56, 35],
];
const read = (lines: [string, number, number, number, number][]) =>
  toMenu({
    width: 1200,
    height: 1600,
    lines: lines.map(([text, left, top, width, height]) => ({ text, left, top, width, height })),
  });
const found = (lines: [string, number, number, number, number][]) =>
  read(lines).dishes.map(({ name, pence }) => [name, pence]);

it("puts each price with its dish on a menu that isn't straight", () => {
  expect(found(turned)).toEqual([
    ["Noodle Arch", undefined],
    ["Pork gyoza (5)", 650],
    ["Pan fried, with chilli oil", undefined],
    ["Edamame", 400],
    ["Karaage", 700],
    ["Ramen", undefined],
    ["Tonkotsu ramen", 1350],
    ["Spicy miso ramen", 1300],
    ["Shoyu ramen", 1250],
    ["Crème brûlée", 600],
    // It can't know which of the two it was.
    ["House red, glass / bottle", undefined],
    ["Iced tea", 350],
  ]);
  const { tilt, dishes } = read(turned);
  expect((tilt * 180) / Math.PI).toBeCloseTo(-2.5, 0);
  // From the start of the dish to the end of its price.
  const { left, width } = dishes[4]!.box;
  expect(left).toBeCloseTo(137, -1);
  expect(left + width).toBeCloseTo(1062, -1);
});

it("keeps the two columns of a menu apart", () => {
  expect(
    found([
      ["Flat white", 50, 100, 200, 30],
      ["3.60", 400, 100, 60, 30],
      ["Lemon cake", 600, 100, 200, 30],
      ["£4.25", 1000, 100, 60, 30],
      ["Tea", 50, 160, 60, 30],
      ["Scone", 600, 160, 100, 30],
      ["3", 1000, 160, 20, 30],
    ]),
  ).toEqual([
    ["Flat white", 360],
    ["Lemon cake", 425],
    ["Tea", undefined],
    ["Scone", 300],
  ]);
});

it("doesn't take calories, years or codes for prices", () => {
  expect(
    found([
      ["Brunch since 1998", 50, 40, 300, 30],
      ["Eggs (VG, GF) 1,020kcal £9.50", 50, 100, 400, 30],
      ["650 kcal", 50, 160, 100, 30],
      ["Toast", 50, 220, 100, 30],
      ["450", 500, 220, 60, 30],
      ["***", 50, 280, 60, 30],
    ]),
  ).toEqual([
    ["Brunch since 1998", undefined],
    ["Eggs", 950],
    ["Toast", undefined],
  ]);
});

it("finds nothing in a photo without words", () => {
  expect(read([])).toMatchObject({ dishes: [], tilt: 0 });
});
