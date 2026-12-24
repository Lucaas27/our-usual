// Public lists can be read by anyone, so the worst words lose a letter there. Lists between people who
// know each other are left alone. Names of places and dishes too: pubs and faggots have names that
// only look rude.

const before = String.raw`(?<![\p{L}\d])`;
const after = String.raw`(?![\p{L}\d])`;

/** Still readable without their last letter, as in "shi*". */
const swearing = new RegExp(
	`${before}((?:\\p{L}*fuc|(?:bull|horse|dog|bat)?sh[i1!]|cun|wan(?=k(?:s|er|ers|ed|ing|y)?${after})|twa(?=ts?${after})|(?:arse|ass)hol))[kte](\\p{L}*)`,
	"giu",
);

/** Words that insult people for who they are keep only their first letter. */
const slurs = new RegExp(
	`${before}(nigg(?:er|a)s?|pakis?|faggot|poofters?|tranny|trannies|retard(?:s|ed)?|spastics?|spaz|chink(?:s|y|ies)?|gooks?|kikes?|wogs?|pikeys?|gypp?os?)${after}`,
	"giu",
);

export const mild = (text: string) =>
	text
		.replaceAll(swearing, "$1*$2")
		.replaceAll(slurs, (word) => `${word.charAt(0)}${"*".repeat(word.length - 1)}`);
