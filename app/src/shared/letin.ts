/** Whether a phone on the same network can reach this computer, as far as the firewall goes. */
export type LetInWhy =
  /** Nothing here keeps it out. */
  | 'open'
  /** Windows has no rule that lets phones in, or one that keeps them out: what stands there after its question was refused. */
  | 'missing' | 'blocked'
  /** Windows treats this network as one of strangers. Cairvio never opens itself there. */
  | 'public'
  /** Windows lets nothing in at all, whatever the rules say. */
  | 'shut'
  /** Another firewall than that of Windows decides, or who runs this computer does. */
  | 'other' | 'managed'
  /** It couldn't be read, or this isn't Windows. */
  | 'unsure';
export interface LetIn {
  why: LetInWhy;
  /** The other firewall. */
  name?: string;
  /** Another device got as far as Cairvio, at this time. So no firewall stops it. */
  knocked?: number;
  /** The person was asked for permission by Windows, and it wasn't given. */
  refused?: true;
  /** It was given, and still no rule came. */
  failed?: true;
  /** Cairvio's own rule that stays, so Windows doesn't ask. */
  kept?: true;
  /** Cairvio's own rule for as long as a phone page is open. */
  passing?: true;
}
/** Which program the phone has to reach: Cairvio, or the Node.js that Expo runs in. */
export type LetInTo = 'cairvio' | 'expo';
