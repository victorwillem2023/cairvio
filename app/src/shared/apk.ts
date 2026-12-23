/** What the window shows while Cairvio makes an app file for Android (an APK) of an Expo app, and hands it to a phone. */

/** A part of the Android tools, with its size on the disk in megabytes. */
export interface ApkPart { name: string; what: string; mb: number }

/** The first one takes long: of this app, or of any app on this computer, which fetches a lot too. */
export type ApkFirst = 'computer' | 'app' | null;

/** A key that says who made an app. `print` tells it from the others, and is no secret. */
export interface ApkKey { print: string; name: string; folder: string; at: number }
/** `gone`: the app had one and it is lost. `moved`: it has none, and there is one of an app that can be this one. `same`: the app in the folder calls itself something else than the one with the first key; the others can be it too. With `moved` it has the same name, but the one with that key stands in that folder now. `two`: the one in use first, then the one from a backup. */
export interface ApkAsk { about: 'gone' | 'moved' | 'same' | 'two'; keys: ApkKey[]; moved?: string }

/** Whether it can be made now, and otherwise what is in the way. Sizes are in gigabytes. */
export type ApkReady =
  | { ok: true; first: ApkFirst }
  | { ok: false; why: 'tools'; folder: string; parts: ApkPart[] }
  | { ok: false; why: 'space'; free: number; needs: number }
  /** It gets its packages with another program than npm. */
  | { ok: false; why: 'packages'; name: string }
  /** The person has to say which key is this app's. */
  | { ok: false; why: 'key' } & ApkAsk
  | { ok: false; why: 'node' | 'copy' | 'no-app' };

/** An app file that is ready. */
export interface ApkMade {
  /** The app's own name, as the phone shows it. */
  name: string;
  at: number; bytes: number; version: number; package: string;
  /** Links that weren't followed: they lead out of the project, to a folder, or nowhere. */
  left?: string[];
  /** Android knows it under another name than the last one, so it comes beside that one. */
  renamed?: true;
}
export interface ApkFailed { /** In plain words. */ say: string; /** The part of the error that tells most. */ detail: string }

export interface ApkDoor {
  url: string;
  /** That address as a QR code: "size|path". The window adds it. */
  qr?: string;
  /** What the phone did last. */
  phone: 'none' | 'in' | 'loading' | 'done';
  until: number;
}

export interface ApkState {
  /** What goes on now. `title`: of which project, when it is another one than the window shows. */
  busy: { step: string; since: number; /** From 0 to 1. Null: not known. */ part: number | null; first: ApkFirst; stopping: boolean; title: string; mine: boolean } | null;
  made: ApkMade | null;
  failed: ApkFailed | null;
  /** Something of the last build can still be running: it didn't stop, or that couldn't be seen. */
  left?: boolean;
  door: ApkDoor | null;
}
export type ApkLook = ApkState & { ready: ApkReady; /** Keys of this app that aren't in use. */ others?: ApkKey[] };
export type ApkShown = { ok: true } | { ok: false; why: 'no-network' | 'gone' | 'failed' };
