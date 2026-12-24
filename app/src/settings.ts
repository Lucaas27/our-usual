import { db } from "./db";

type Setting = "look" | "sign-in-offered" | "town";

export function readSetting(name: Setting) {
  return db.getAllSync<{ value: string }>("SELECT value FROM settings WHERE name = ?", [name])[0]
    ?.value;
}

export function saveSetting(name: Setting, value: string) {
  db.runSync("INSERT OR REPLACE INTO settings (name, value) VALUES (?, ?)", [name, value]);
}
