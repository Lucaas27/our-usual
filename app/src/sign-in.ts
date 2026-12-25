import * as Apple from "expo-apple-authentication";
import { AuthRequest, exchangeCodeAsync, Prompt } from "expo-auth-session";

export type Provider = "apple" | "google";

/** What Apple or Google says about someone, for our server to check, and the name they gave. */
export type Proof = {
  token: string;
  name?: string;
  /** Lets our server take the app off their Apple account, in the next five minutes. */
  appleCode?: string;
};

// A public name for the app, not a secret.
export const googleClientId =
  "618847436398-9gsq0nv8ugo4chehnjc90dnrsmendjv0.apps.googleusercontent.com";
const googleScheme = googleClientId.split(".").reverse().join(".");

const google = {
  authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenEndpoint: "https://oauth2.googleapis.com/token",
};

/** Shows Apple's or Google's own sign-in. Gives nothing if the person closes it. */
export function askFor(provider: Provider, code: string): Promise<Proof | undefined> {
  return provider === "apple" ? askApple(code) : askGoogle(code);
}

async function askApple(code: string): Promise<Proof | undefined> {
  try {
    const { identityToken, fullName, authorizationCode } = await Apple.signInAsync({
      requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME],
      nonce: code,
    });
    if (!identityToken) throw new Error("Apple gave no token");
    return {
      token: identityToken,
      name: fullName?.givenName ?? undefined,
      appleCode: authorizationCode ?? undefined,
    };
  } catch (error) {
    if ((error as { code?: string }).code === "ERR_REQUEST_CANCELED") return undefined;
    throw error;
  }
}

async function askGoogle(code: string): Promise<Proof | undefined> {
  const redirectUri = `${googleScheme}:/signed-in`;
  const request = new AuthRequest({
    clientId: googleClientId,
    redirectUri,
    scopes: ["openid", "profile"],
    // Lets someone with two Google accounts choose, instead of taking the last one used.
    prompt: Prompt.SelectAccount,
    extraParams: { nonce: code },
  });
  const answer = await request.promptAsync(google);
  if (answer.type === "cancel" || answer.type === "dismiss") return undefined;
  if (answer.type === "error" && answer.params.error === "access_denied") return undefined;
  if (answer.type !== "success" || !answer.params.code) throw new Error("Google sign-in failed");
  const { idToken } = await exchangeCodeAsync(
    {
      clientId: googleClientId,
      redirectUri,
      code: answer.params.code,
      extraParams: { code_verifier: request.codeVerifier ?? "" },
    },
    google,
  );
  if (!idToken) throw new Error("Google gave no token");
  return { token: idToken, name: givenName(idToken) };
}

/** Only fills in a box that the person can change. Our server does the checking. */
function givenName(token: string) {
  try {
    const part = token.split(".")[1]!.replaceAll("-", "+").replaceAll("_", "/");
    const bytes = Uint8Array.from(atob(part), (letter) => letter.charCodeAt(0));
    const { given_name: name } = JSON.parse(new TextDecoder().decode(bytes)) as {
      given_name?: unknown;
    };
    return typeof name === "string" ? name : undefined;
  } catch {
    return undefined;
  }
}
