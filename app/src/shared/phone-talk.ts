/** What Cairvio understood, as the phone shows it. */
export interface PhoneSays { heard?: string; says?: string; tone?: 'no' | 'busy'; /** What can be pressed under it. */ press: { id: string; label: string; main?: true }[] }
/** Where the words go: the board does them, the prompt keeps them until it is sent. */
export type TalkTo = 'board' | 'prompt';
export type PhoneTalk =
  /** The phone came or went, or the way to it shut. */
  | { is: 'phone'; name: string | null; shut?: true }
  /** The phone began to listen, or stopped. */
  | { is: 'talks'; on: boolean }
  | { is: 'words'; text: string }
  /** One sentence. More can follow while the phone goes on listening. */
  | { is: 'said'; text: string }
  /** They chose on the phone where the words go. */
  | { is: 'to'; to: TalkTo }
  | { is: 'pressed'; id: string };
export interface PhoneTalkApi {
  open(): Promise<{ url: string; qr?: string; phone?: string }>;
  /** The code is out of sight. A phone that is in can go on. */
  leave(): Promise<void>;
  stop(): Promise<void>;
  /** What stands on the page now, so it is heard better. */
  names(names: string[]): Promise<void>;
  show(says: PhoneSays | null): Promise<void>;
  /** Talk was pressed on the computer while the phone is the microphone. */
  listen(on: boolean): Promise<void>;
  to(to: TalkTo): Promise<void>;
  onTalk(cb: (what: PhoneTalk) => void): () => void;
}
