---
name: shorts
description: Films the owner's real web app and makes a tall video of 15 to 30 seconds for TikTok, Reels or YouTube Shorts. Use it when the owner wants a trailer, teaser, short, promo or ad for their app.
---

# Shorts and ads

`film.mjs` stands beside this file and films an app that runs on this computer. It moves the app's clock picture by picture, so the video is smooth on a busy computer. It opens no window and never uses the owner's mouse.

## Rules
- **Only what the app really does.** Use it as a person would. Never change the app, or lay something over it, to show what it can't do. Cutting out a wait is fine.
- **Never the owner's own data.** Film a copy of the project with examples you made up: no real names, addresses, photos or accounts. Look where the copy keeps its data and what it talks to before you press anything: a copy can still write to a real database or send a real message.
- **Everything may be used in an ad.** Know the licence of each font, picture and sound, and tell the owner which you couldn't confirm. That goes for fonts of Windows and the Mac too.
- **No made-up customers, reviews or numbers.**
- **You never post it.** The owner does.

## 1. The brief
Read what the app is about and use it once. Then propose, in four lines: who it is for, the one thing they should remember, what the video shows of it, and what they should do next. Ask only what you can't find out. The owner's yes on the opening counts for the brief too.

## 2. Three openings
Start the copy, and make `shorts/<name>/short.mjs` in it:

```js
export default {
  name: 'recipes-short', url: 'http://localhost:5173',
  font: './Inter-Bold.ttf',            // left out: the font of the app
  look: { paper: '#ffffff', ink: '#17181a', accent: '#1f5eff', onAccent: '#ffffff' },
  phone: true, width: 432, night: false,   // a phone with a touch screen; false: a computer with a mouse. width: 360, 432 or 540
  outside: [],                         // hosts the app needs, like tiles.example.com; the rest is closed off, and film names them
  before: async s => { await s.open('/'); },   // runs before each scene, in a clean browser
  openings: ['cook', 'question', 'result'], short: ['cook', 'add', 'end'],
  scenes: {
    cook: async s => {
      await s.say('Dinner is in the fridge.');
      await s.click('#find'); await s.until("document.querySelector('.recipe')");
      await s.say('You just didn\'t know.', { accent: true });
      await s.film(1.6, t => s.run(`scrollTo(0, ${200 * s.ease(t)})`));
    },
    end: async s => { await s.card({ title: 'Recipes', line: 'Cook what you have.', ask: 'Try it free' }, 3); },
  },
};
```

What a scene has: `open(path)`, `film(seconds, (t, i) => …)`, `say(words, { accent, place })`, `quiet()`, `point`, `click`, `drag(from, to, seconds, { hold, letGo })` with a CSS selector or `[x, y]`, `type(text)`, `key(name, seconds)`, `wheel(by, seconds)`, `zoom(target, times, seconds)`, `hideHand()`, `until(test)`, `run(js)`, `css(text)`, `dissolve(change)`, `card({ title, line, ask, small }, seconds)`, `picture(name)`, `width`, `height`. `run`, `until`, `css` and `picture` aren't filmed. Before the first filmed step time just runs, so get the app ready there.

- **Find your way first** with a scene that only takes pictures: `await s.picture('start')`.
- **Each scene starts from nothing**, so slow work is done again in each. Keep moments that need the same work in one scene.
- A swipe is a `drag`. Something that needs a long press gets `hold: 0.6`. `letGo: false` ends the scene before anything is sent or saved.
- Put words where they hide nothing that matters: `top`, `middle` or `low`.
- Maps and pictures of others often have to be credited: `small` on the last card.

`node <folder>/film.mjs film short.mjs cook question result --draft` films quickly and small. Look at each with `look`, then film them without `--draft`.

The three differ in their idea: the strongest result first, a question or problem people know, or something surprising that moves. Something moves in the first half second, and the words are at most seven. Give the owner the three files, say which you would take, and wait for their pick.

## 3. The short
- 15 to 30 seconds, 5 to 8 scenes, one thing in each. A cut every 2 to 4 seconds, and always something that moves.
- It has to work without sound, so the words tell it. One short line at a time, long enough to read; `film` says when one isn't.
- Show the thing happen: the click, the typing, then the result. Close by, with `zoom`, so it can be seen on a phone.
- End with the name and one thing to do that is possible today.

Film the scenes, then `film.mjs join short.mjs` and `film.mjs look short.mjs`. Look at the sheet, and repair what stands still, jumps or can't be read. `made/<name>.txt` holds every line with its time.

## 4. The critic
Give a fresh agent `critic.md` (beside this file), the video, its sheet and its `.txt`, the brief and the folder of the app. Don't tell it what you think. Repair what it finds and film those scenes again. After a change to a claim or to the opening, ask a fresh one again, at most three rounds. What stays open, you tell the owner.

## 5. Hand it over
The MP4, how long it is, what the critic found and what is still open. Say that it has no sound. For music: `film --bare` and `join --bare` make the same video without the words over it (the last card stays), which the owner adds to a video in the Studio, with titles and music made there.

`made/` stays out of git, unless the owner wants it there.
