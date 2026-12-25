import type { Profile } from "../account";

const both =
  "Nobody else can see what you share, and you can’t see what other people share. Your diary is still yours: you can add to it, and it saves to your account.";

/** What to tell someone we stopped from sharing. `start-questions.ts` does so once. */
export const suspensions: Record<
  NonNullable<Profile["suspended"]>,
  { title: string; words: string }
> = {
  suspended: {
    title: "Your account is suspended",
    words: `${both} If you think this is a mistake, write to us from Settings.`,
  },
  banned: {
    title: "You’re banned from sharing",
    words: `${both} This is for good, and deleting your account won’t undo it. If you think it’s a mistake, write to us from Settings.`,
  },
};
