import { db } from "./db";

type Setting =
  | "look"
  | "sign-in-offered"
  | "town"
  | "notices"
  | "waiting-since"
  | "draft"
  | "rules-asked"
  | "nearby-hidden"
  | "discover";

export function readSetting(name: Setting) {
  return db.getAllSync<{ value: string }>("SELECT value FROM settings WHERE name = ?", [name])[0]
    ?.value;
}

export function saveSetting(name: Setting, value: string) {
  db.runSync("INSERT OR REPLACE INTO settings (name, value) VALUES (?, ?)", [name, value]);
}

export function forgetSetting(name: Setting) {
  db.runSync("DELETE FROM settings WHERE name = ?", [name]);
}
