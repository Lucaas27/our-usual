// The map squares that UK place files are split into, and what a file holds. The phone and
// the job that builds the files (`place-data/`) both use this, so they can't disagree.
// It must not import anything: Node runs it as it is.

/** Standard web map tiles at this zoom are about 3 km across in the UK. */
const zoom = 13;
const across = 2 ** zoom;

export type Position = { longitude: number; latitude: number };

/** One place in a file. New fields may only be added to the end, for phones with an older app. */
export type PlaceRow = [
  id: string,
  name: string,
  kind: string,
  address: string,
  longitude: number,
  latitude: number,
  confidence: number,
];

export type SquareFile = { places: PlaceRow[] };

function column({ longitude }: Position) {
  return Math.floor(((longitude + 180) / 360) * across);
}

function row({ latitude }: Position) {
  const angle = (latitude * Math.PI) / 180;
  return Math.floor(((1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2) * across);
}

/** The name of the square a position is in, like "4041-2650": its column, then its row. */
export const squareAt = (position: Position) => `${column(position)}-${row(position)}`;

/** The square a position is in, then the eight that touch it. */
export function squaresAround(position: Position) {
  const x = column(position);
  const y = row(position);
  const steps = [0, -1, 1];
  return steps.flatMap((down) => steps.map((right) => `${x + right}-${y + down}`));
}
