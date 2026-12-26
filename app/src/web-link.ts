/** As long as anything else that someone writes down. */
export const longestLink = 2000;

/** Whether this is the address of a web page, and nothing that could open another app or a file. */
export function isWebLink(value: unknown): value is string {
  if (typeof value !== "string" || value.length > longestLink || /\s/.test(value)) return false;
  try {
    const { protocol, hostname } = new URL(value);
    return /^https?:$/.test(protocol) && hostname !== "";
  } catch {
    return false;
  }
}

/** "instagram.com", to say where a link leads. */
export const siteOf = (link: string) => new URL(link).hostname.replace(/^www\./, "");
