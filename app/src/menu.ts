import { requireNativeModule } from "expo";
import { toPence } from "./places";

/** One line of words, in the photo's own pixels, from its top left corner. */
export type MenuLine = { text: string; left: number; top: number; width: number; height: number };
export type MenuText = { width: number; height: number; lines: MenuLine[] };

export type MenuDish = {
  name: string;
  /** Missing when the menu shows none beside it, or several. */
  pence?: number;
  /** Where it is on the photo, with its price. It is turned around its middle, by the menu's tilt. */
  box: { left: number; top: number; width: number; height: number };
};
export type Menu = { width: number; height: number; tilt: number; dishes: MenuDish[] };

/** Reads a menu on the phone itself. The photo isn't sent anywhere. */
export async function readMenu(uri: string): Promise<Menu> {
  const reader = requireNativeModule<{ readAsync(uri: string): Promise<MenuText> }>("MenuReader");
  return toMenu(await reader.readAsync(uri));
}

// Calories, which big places in the UK must show, look like prices.
const calories = /\(?\b\d[\d,]*\s*k?cals?\b\)?/gi;
/** "(v)", "(VG, GF)" and the like. */
const diets = /\s*[([](?:(?:vg|ve|gf|df|v|n)[\s,/·]*)+[)\]]/gi;
// The pound sign is sometimes read as a letter E. Whole numbers of three digits are rarely prices.
const price = /^[£€E]?\s?(\d{1,3}[.,]\d{1,2}|\d{1,2})$/;
const priceAtEnd = /^(.*\p{L}.*?)[\s.…·_-]+(?:[£€E]\s?)?(\d{1,3}[.,]\d{1,2}|\d{1,2})$/u;
const severalPrices = /[£€]?\d+(?:[.,]\d+)?\s*[/|]\s*[£€]?\d+(?:[.,]\d+)?$/;

type Row = { name: string; pence?: number; line: MenuLine };

/** Finds the dishes in the lines of a menu, and puts each price with the dish it is beside. */
export function toMenu({ width, height, lines }: MenuText): Menu {
  const rows: Row[] = [];
  const prices: { pence: number; line: MenuLine }[] = [];
  for (const line of lines) {
    const text = line.text.replaceAll(calories, " ").trim();
    const alone = price.exec(text)?.[1];
    if (alone) {
      prices.push({ pence: toPence(alone)!, line });
      continue;
    }
    const both = severalPrices.test(text) ? undefined : priceAtEnd.exec(text);
    const name = tidy(both?.[1] ?? text.replace(severalPrices, ""));
    if (name) rows.push({ name, line, ...(both && { pence: toPence(both[2]!) }) });
  }

  const tilt = tiltOf(rows, prices);
  const paired = new Map<Row, (typeof prices)[number]>();
  for (const one of prices) {
    const row = beside(rows, one.line, tilt);
    if (row && row.pence === undefined && !paired.has(row)) paired.set(row, one);
  }
  const dishes = rows.map((row): MenuDish => {
    const found = paired.get(row);
    const pence = row.pence ?? found?.pence;
    return {
      name: row.name,
      ...(pence !== undefined && { pence }),
      box: boxOf(row.line, found?.line, tilt),
    };
  });
  return { width, height, tilt, dishes };
}

function tidy(text: string) {
  const name = text
    .replaceAll(diets, "")
    // The number some menus give each dish.
    .replace(/^\d{1,3}[.)]\s+/, "")
    .replace(/[\s.…·_,:-]+$/, "")
    .replace(/^[\s.…·_•*-]+/, "")
    .replaceAll(/\s+/g, " ")
    .slice(0, 100);
  if (!/\p{L}{2}/u.test(name)) return undefined;
  // Capitals are the menu's style, not the dish's name.
  return name === name.toLocaleUpperCase("en-GB")
    ? name.charAt(0) + name.slice(1).toLocaleLowerCase("en-GB")
    : name;
}

const middleOf = ({ left, top, width, height }: MenuLine) => ({
  x: left + width / 2,
  y: top + height / 2,
});

/** How far a price is above or below the row that a line starts, once the menu's tilt is undone. */
function offRow(line: MenuLine, other: MenuLine, tilt: number) {
  const [a, b] = [middleOf(line), middleOf(other)];
  return Math.abs(b.y - a.y - (b.x - a.x) * Math.tan(tilt));
}

/** The nearest dish to the left of a price, on the same row. */
function beside(rows: Row[], line: MenuLine, tilt: number) {
  const near = rows.filter(
    (row) =>
      row.line.left + row.line.width <= line.left + line.width / 2 &&
      offRow(row.line, line, tilt) < line.height * 0.6,
  );
  return near.sort((a, b) => b.line.left + b.line.width - (a.line.left + a.line.width))[0];
}

const degree = Math.PI / 180;

/**
 * How far the menu is turned in the photo. The reader's own boxes hardly show it, so this looks for
 * the turn that puts the prices level with dishes. Across a wide menu, a small one moves a price by
 * a whole row.
 */
function tiltOf(rows: Row[], prices: { line: MenuLine }[]) {
  let best = { tilt: 0, cost: Infinity };
  for (let step = -40; step <= 40; step += 1) {
    const tilt = (step / 4) * degree;
    let cost = Math.abs(step) / 200;
    for (const { line } of prices) {
      const row = beside(rows, line, tilt);
      cost += row ? offRow(row.line, line, tilt) / line.height : 1;
    }
    if (cost < best.cost) best = { tilt, cost };
  }
  return best.tilt;
}

/** Around a dish and its price, before it is turned. */
function boxOf(line: MenuLine, other: MenuLine | undefined, tilt: number): MenuDish["box"] {
  // The reader's boxes are upright, so a turned line makes its box taller.
  const height = Math.max(
    line.height - line.width * Math.abs(Math.sin(tilt)),
    Math.min(line.height, other?.height ?? line.height) * 0.7,
  );
  const right = Math.max(line.left + line.width, other ? other.left + other.width : 0);
  const width = (right - line.left) / Math.cos(tilt);
  const start = middleOf(line);
  const x = (line.left + right) / 2;
  const y = start.y + (x - start.x) * Math.tan(tilt);
  return { left: x - width / 2, top: y - height / 2, width, height };
}
