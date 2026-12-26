/** What decides whether two names are the same. */
export function plainName(name: string) {
  return name.trim().toLocaleLowerCase("en-GB");
}

export const sameName = (a: string, b: string) => plainName(a) === plainName(b);
