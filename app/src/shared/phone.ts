import type { Played } from './played';

/** What the window shows while the person tries their app on a phone. The phone reaches it through a door of Cairvio's own. */

/** One thing that happened, oldest first in `PhoneState.events`. `at` is a time in milliseconds. */
export type PhoneEvent =
  /** A request the phone made. It is added when it starts and replaced (same `id`) when it ends. */
  | { id: string; at: number; kind: 'request'; method: string; path: string; /** null while it is under way, or when no answer came. */ status: number | null;
    ms: number | null; bytes: number | null; /** What the browser asked it for. */ use: 'page' | 'data' | 'file'; /** No answer: why. */ failed?: string; /** What the app's own server logged about it. */ server?: ServerLine[]; /** The start of a text answer that failed, with secrets left out. */ answer?: string }
  /** The page itself: another address was opened, or a line in its console. */
  | { id: string; at: number; kind: 'open'; path: string; ms?: number }
  | { id: string; at: number; kind: 'log'; level: 'info' | 'warn' | 'error'; text: string; /** The page it was on. */ page?: string; /** How often in a row. */ times?: number };
export interface ServerLine { at: number; level: 'info' | 'warn' | 'error'; text: string }

/** An app made with Expo. It opens in Expo Go on the phone, not in a browser. */
export interface ExpoApp {
  sdk: number | null;
  /** The SDK Expo Go in the App Store runs now. Null: not known. */
  store: number | null;
  /** What Expo Go doesn't have in it. With any of these the app can't open there. */
  native: string[];
  /** Signed in to Expo on this computer. An iPhone asks for that. */
  account: boolean;
}

export interface PhoneState {
  /** What the QR code holds. It has a code in it that works once, so it changes after each phone that comes in. */
  url: string;
  /** That address as a QR code: "size|path". The window adds it. */
  qr?: string;
  /** A phone went through the door. `device`: "iPhone", "Android phone" or "Phone". */
  phone: { device: string; live: boolean } | null;
  events: PhoneEvent[];
  /** The page on the phone tells nothing: its errors stay unseen, and it gets no played location. Its requests are here. */
  blind?: boolean;
  /** The location Cairvio plays to it. Null: none, so the phone's own counts. */
  played?: Played | null;
  expo?: ExpoApp;
  /** Requests that failed plus errors in the page. */
  errors: number;
}
/** The most events that are kept. They live in memory only. */
export const MOST_EVENTS = 400;
/** What came of opening the door. */
export type PhoneOpened = { ok: true; state: PhoneState } | { ok: false; why: 'no-app' | 'no-network' | 'failed'; detail?: string };
