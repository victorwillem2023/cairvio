import type { SessionInfo, Shape } from '../shared/types';

/** A picture by itself, which goes in the app as it is. */
export const isPicture = (shape: Shape) => shape === 'post' || shape === 'story' || shape === 'banner';
export const USE_PICTURE = 'Use the picture I made in the studio and picked in my app. What it is for stands beside it, in what I asked. It is ready to use, so don’t draw it again.';

/** The work that is going on in this project: that is where its app is being made, so a picture goes there. */
export const workNow = (all: SessionInfo[], project: string): SessionInfo | undefined => all
  .filter((s) => s.project === project && !s.closed && !s.spike && !s.first && (s.state === 'working' || s.state === 'quiet') && s.stages.includes('build') && !s.stages.includes('commit'))
  .sort((a, b) => b.updated - a.updated)[0];
