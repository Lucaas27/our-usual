import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";

/** The few things publishing needs from a bucket. It can't delete, on purpose. */
export type Bucket = {
  read(key: string): Promise<string | undefined>;
  /** JSON, already compressed if `compressed` says so. */
  write(key: string, body: Buffer, compressed: boolean): Promise<void>;
  /** The MD5 of every file whose name starts like this. */
  list(prefix: string): Promise<Map<string, string>>;
};

export const md5 = (body: Buffer) => createHash("md5").update(body).digest("hex");

function setting(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing`);
  return value;
}

/**
 * Uses R2's S3 address, because Cloudflare's own API allows only 1,200 requests every five
 * minutes. R2 takes an ordinary API token there: its ID, and its value hashed.
 */
export async function placesBucket(): Promise<Bucket> {
  const token = setting("CLOUDFLARE_API_TOKEN");
  const account = setting("CLOUDFLARE_ACCOUNT_ID");
  const address = `https://${account}.r2.cloudflarestorage.com/places`;
  const client = new AwsClient({
    accessKeyId: await tokenId(token, account),
    secretAccessKey: createHash("sha256").update(token).digest("hex"),
    service: "s3",
    region: "auto",
  });

  // Errors name the file and the status only, so nothing about the account reaches a public log.
  async function ask(what: string, url: string, init?: RequestInit) {
    const response = await client.fetch(url, {
      ...init,
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok && response.status !== 404) {
      throw new Error(`R2 answered ${response.status} to ${what}`);
    }
    return response;
  }

  return {
    async read(key) {
      const response = await ask(`reading ${key}`, `${address}/${key}`);
      return response.ok ? response.text() : undefined;
    },
    async write(key, body, compressed) {
      const response = await ask(`writing ${key}`, `${address}/${key}`, {
        method: "PUT",
        body: new Uint8Array(body),
        headers: {
          "Content-Type": "application/json",
          ...(compressed && { "Content-Encoding": "gzip" }),
        },
      });
      if (!response.ok) throw new Error(`R2 has no bucket called places`);
    },
    async list(prefix) {
      const found = new Map<string, string>();
      let next: string | undefined;
      do {
        const query = new URLSearchParams({ "list-type": "2", prefix });
        if (next) query.set("continuation-token", next);
        const response = await ask(`listing ${prefix}`, `${address}?${query}`);
        const page = await response.text();
        for (const [, item = ""] of page.matchAll(/<Contents>(.*?)<\/Contents>/gs)) {
          const key = /<Key>(.*?)<\/Key>/.exec(item)?.[1];
          const hash = /<ETag>(?:&quot;|")?([0-9a-f]+)/.exec(item)?.[1];
          if (key && hash) found.set(key, hash);
        }
        next = /<NextContinuationToken>(.*?)<\/NextContinuationToken>/.exec(page)?.[1];
      } while (next);
      return found;
    },
  };
}

async function tokenId(token: string, account: string) {
  // A token belongs to a person or to the account, and each is checked at its own address.
  for (const owner of ["user", `accounts/${account}`]) {
    const response = await fetch(`https://api.cloudflare.com/client/v4/${owner}/tokens/verify`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) continue;
    const { result } = (await response.json()) as { result?: { id?: string } };
    if (result?.id) return result.id;
  }
  throw new Error("Cloudflare doesn't accept CLOUDFLARE_API_TOKEN");
}
