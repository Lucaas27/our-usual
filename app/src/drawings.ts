import type { Kind } from "./places";

/** How a part of a drawing moves. See `ui/kind-picture.tsx`. */
export type Move = "steam" | "sway" | "dip" | "hop" | "fizz" | "glow";

/** `after` is how many seconds later it starts than the others. */
export type Part = { svg: string; move?: Move; after?: number };

export const drawingSize = { width: 300, height: 200 };

const steam: Part[] = [
  "M122 62q-10-13 0-26t0-26",
  "M150 56q-10-13 0-26t0-26",
  "M178 62q-10-13 0-26t0-26",
].map((path, index) => ({
  svg: `<path d="${path}" fill="none" stroke="#FFF" stroke-width="6" stroke-linecap="round"/>`,
  move: "steam",
  after: index * 1.1,
}));

/** One for each kind of place, from the approved mockups. They stand in for a photo, back to front. */
export const drawings: Record<Kind, { ground: string; parts: Part[] }> = {
  Coffee: {
    ground: "#1F5C5A",
    parts: [
      {
        svg: '<circle cx="150" cy="104" r="86" fill="#F3EDE2"/><circle cx="150" cy="104" r="72" fill="#DED4C3"/><rect x="204" y="90" width="50" height="26" rx="13" fill="#FBF8F1"/><circle cx="150" cy="104" r="60" fill="#FBF8F1"/><circle cx="150" cy="104" r="51" fill="#9A5B34"/>',
      },
      {
        svg: '<path d="M150 144c-34-20-44-40-34-54 10-12 28-8 34 6 6-14 24-18 34-6 10 14 0 34-34 54z" fill="#F6E3C8"/><path d="M150 128c-18-12-24-22-19-30 6-7 15-4 19 5 4-9 13-12 19-5 5 8-1 18-19 30z" fill="#9A5B34"/>',
        move: "sway",
      },
      ...steam,
    ],
  },
  Restaurant: {
    ground: "#B5382E",
    parts: [
      {
        svg: '<circle cx="146" cy="104" r="86" fill="#1D2436"/><circle cx="146" cy="104" r="74" fill="#E9A84C"/><g fill="none" stroke="#FBE3A6" stroke-width="7" stroke-linecap="round"><path d="M88 116q24-24 48 0t48 0"/><path d="M84 132q24-24 48 0t52 0"/><path d="M98 148q22-22 44 0t40 0"/></g><ellipse cx="118" cy="76" rx="25" ry="20" fill="#FFF9EC"/><circle cx="119" cy="77" r="11" fill="#F28C28"/><path d="M156 46l44 14-12 40-44-14z" fill="#23402F"/><g fill="#5FA052"><circle cx="182" cy="122" r="6"/><circle cx="168" cy="108" r="5"/><circle cx="196" cy="112" r="5"/></g>',
      },
      {
        svg: '<path d="M292 38 176 92M292 60 186 104" stroke="#F1D9B0" stroke-width="7" stroke-linecap="round"/>',
        move: "dip",
      },
      ...steam,
    ],
  },
  "Pub or bar": {
    ground: "#28492F",
    parts: [
      {
        svg: '<circle cx="50" cy="42" r="32" fill="#F0C56A"/>',
        move: "glow",
      },
      {
        svg: '<circle cx="250" cy="42" r="32" fill="#F0C56A"/>',
        move: "glow",
        after: 1.8,
      },
      {
        svg: '<g fill="#F0C56A"><circle cx="50" cy="42" r="13"/><circle cx="250" cy="42" r="13"/></g><path d="M84 28h60l-8 144H92z" fill="#D98A24"/><path d="M84 28h60l-2 32H86z" fill="#FFF3D9"/><path d="M160 46h60l-8 126h-44z" fill="#5A2A17"/><path d="M160 46h60l-2 25h-56z" fill="#F4E2C2"/>',
      },
      ...[
        [102, 154, 3.5],
        [116, 160, 2.6],
        [127, 150, 3.2],
        [110, 148, 2.2],
      ].map(([x, y, r], index): Part => ({
        svg: `<circle cx="${x}" cy="${y}" r="${r}" fill="#FFE7B3"/>`,
        move: "fizz",
        after: index * 0.8,
      })),
    ],
  },
  Bakery: {
    ground: "#B8674F",
    parts: [
      {
        svg: '<circle cx="150" cy="106" r="88" fill="#F9F2EA"/><circle cx="150" cy="106" r="70" fill="#EDE1D5"/><path d="M76 128q4-62 74-66 70 4 74 66-18 12-34-6-14-16-40-16t-40 16q-16 18-34 6z" fill="#C97A2F"/><g fill="none" stroke="#F0B45F" stroke-width="9" stroke-linecap="round"><path d="M104 82q10 12 10 26"/><path d="M134 68q6 14 4 32"/><path d="M168 68q-6 14-4 32"/><path d="M198 82q-10 12-10 26"/></g>',
      },
      ...[
        [126, 146],
        [146, 152],
        [168, 146],
      ].map(([x, y], index): Part => ({
        svg: `<circle cx="${x}" cy="${y}" r="9" fill="#B22F4B"/>`,
        move: "hop",
        after: index * 0.25,
      })),
      ...steam,
    ],
  },
  Takeaway: {
    ground: "#2E5E8C",
    parts: [
      ...[
        "M104 40l16-3 14 80-16 3z",
        "M128 26h16v84h-16z",
        "M152 34l16-3 4 80-16 3z",
        "M176 28l16 3-12 82-16-3z",
        "M196 46l15 5-20 74-15-5z",
      ].map((path, index): Part => ({
        svg: `<path d="${path}" fill="#F2C14E"/>`,
        move: "hop",
        after: index * 0.2,
      })),
      {
        svg: '<path d="M92 88h116l-14 88h-88z" fill="#D8433B"/><path d="M92 88q58 30 116 0l-3 20q-55 26-110 0z" fill="#F3EDE2"/>',
      },
      ...steam,
    ],
  },
};
