import type { Mind } from '../shared/storm';

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">${body}</svg>`;
const text = (x: number, y: number, size: number, fill: string, say: string, more = '') => `<text x="${x}" y="${y}" font-family="sans-serif" font-size="${size}" font-weight="700" fill="${fill}"${more}>${say}</text>`;
/** Examples of what the three could say about a look, for the practice window: nobody reads what the app is. */
export const LOOK_TAKES: Record<Mind, { ideas: [name: string, what: string, art: string][]; asks: [ask: string, ...answers: string[]] }> = {
  dreamer: {
    ideas: [
      ['Big things, big letters', 'What matters most stands largest, so you see it before you read.', svg(`<rect width="320" height="200" fill="#e9eef2"/>${text(12, 82, 88, '#0d1117', 'Today', ' textLength="296" lengthAdjust="spacingAndGlyphs"')}${text(12, 128, 40, '#0d1117', 'Tomorrow', ' textLength="296" lengthAdjust="spacingAndGlyphs"')}${text(12, 158, 24, '#0d1117', 'This week')}${text(12, 180, 14, '#0d1117', 'Later')}<rect x="12" y="188" width="60" height="4" fill="#e4432d"><animate attributeName="width" values="60;296;60" dur="6s" repeatCount="indefinite"/></rect>`)],
      ['Two flat colours', 'One colour is what you have, the other is the room that is left.', svg('<rect width="320" height="200" fill="#ffb8cd"/><path d="M0 120L60 96L120 118L180 70L250 92L320 60V200H0Z" fill="#0a4a2f"><animate attributeName="d" values="M0 120L60 96L120 118L180 70L250 92L320 60V200H0Z;M0 90L60 116L120 88L180 104L250 64L320 84V200H0Z;M0 120L60 96L120 118L180 70L250 92L320 60V200H0Z" dur="8s" repeatCount="indefinite"/></path>')],
    ],
    asks: ['What should it feel like when you open it?', 'Bright and sharp', 'Dark and calm', 'Full of strong colour'],
  },
  user: {
    ideas: [
      ['Only what changed', 'Everything is quiet, and what is new since yesterday lights up.', svg(`<rect width="320" height="200" fill="#0b0d12"/>${[44, 84, 124, 164].map((y, i) => `<rect x="20" y="${y - 12}" width="${[70, 90, 56, 80][i]}" height="10" rx="5" fill="#3a4150"/>${text(226, y, 26, '#3a4150', ['128', '64', '12', '7'][i]!)}`).join('')}${text(226, 84, 26, '#ffffff', '64')}<circle cx="212" cy="75" r="5" fill="#ffffff"><animate attributeName="opacity" values="1;0.1;1" dur="3s" repeatCount="indefinite"/></circle>`)],
      ['Step inside', 'Press a number and you stand in what it is made of.', svg(`<rect width="320" height="200" fill="#ffffff"/>${text(18, 42, 30, '#11131a', '77')}<rect y="58" width="320" height="50" fill="#1f3bff"><animate attributeName="height" values="50;142;142;50" keyTimes="0;0.35;0.7;1" dur="6s" repeatCount="indefinite"/></rect><path d="M0 108H320M0 140H320M0 168H320" stroke="#d6dae3"/>`)],
    ],
    asks: ['How much do you want to see first?', 'One thing', 'About five things', 'Everything'],
  },
  doubter: {
    ideas: [
      ['The number opens', 'Touch it and it slides apart, so you see what is inside.', svg(`<rect width="320" height="200" fill="#0a2229"/>${text(24, 98, 84, '#e9f2f3', '48')}<rect y="78" width="320" height="4" fill="#0a2229"><animate attributeName="height" values="4;44;44;4" keyTimes="0;0.3;0.7;1" dur="5s" repeatCount="indefinite"/></rect><rect x="190" y="92" width="100" height="8" rx="4" fill="#ffb347"/><path d="M24 150H296M24 172H220" stroke="#2f5560" stroke-width="6" stroke-linecap="round"/>`)],
      ['Follow the threads', 'Lines run from where it came from to where it goes.', svg(`<rect width="320" height="200" fill="#10252b"/>${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M20 ${30 + i * 28}C140 ${30 + i * 28} 180 ${170 - i * 26} 300 ${170 - i * 26}" fill="none" stroke="${i === 2 ? '#ffb347' : '#5d7d86'}" stroke-width="${i === 2 ? 6 : 3}" stroke-dasharray="14 8"><animate attributeName="stroke-dashoffset" values="44;0" dur="${3 + i * 0.4}s" repeatCount="indefinite"/></path>`).join('')}`)],
    ],
    asks: ['When should it move?', 'All the time, a little', 'Only when I touch it', 'Only when something changed'],
  },
};
