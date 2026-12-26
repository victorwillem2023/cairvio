/** What Cairvio understood, as the phone shows it. */
export interface PhoneSays { heard?: string; says?: string; tone?: 'no' | 'busy'; /** What can be pressed under it. */ press: { id: string; label: string; main?: true }[] }
export type PhoneMode = 'do' | 'type';
export type PhoneTalk =
  /** The phone came or went, or the way to it shut. */
  | { is: 'phone'; name: string | null; shut?: true }
  /** Somebody holds the button. */
  | { is: 'talks' }
  | { is: 'words'; text: string }
  | { is: 'said'; text: string; mode: PhoneMode }
  | { is: 'pressed'; id: string };
export interface PhoneTalkApi {
  open(): Promise<{ url: string; qr?: string; phone?: string }>;
  /** The code is out of sight. A phone that is in can go on. */
  leave(): Promise<void>;
  stop(): Promise<void>;
  /** What stands on the page now, so it is heard better. */
  names(names: string[]): Promise<void>;
  show(says: PhoneSays | null): Promise<void>;
  onTalk(cb: (what: PhoneTalk) => void): () => void;
}
