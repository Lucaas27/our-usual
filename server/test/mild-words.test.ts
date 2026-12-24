import { expect, it } from "vite-plus/test";
import { mild } from "../src/mild-words.ts";

it("takes a letter from the worst words, and nearly all of a slur", () => {
	expect(mild("This place is shit")).toBe("This place is shi*");
	expect(mild("SHIT. Fucking awful, wankers!")).toBe("SHI*. Fuc*ing awful, wan*ers!");
	expect(mild("bullshit, sh1t, twats and an arsehole")).toBe(
		"bullshi*, sh1*, twa*s and an arsehol*",
	);
	expect(mild("a paki shop")).toBe("a p*** shop");
});

it("leaves ordinary words alone, food and place names too", () => {
	const fine =
		"Faggots and peas at The Cock in Scunthorpe, shiitake, cocktails, spotted dick, a Maine coon, Twatt, swank";
	expect(mild(fine)).toBe(fine);
});
