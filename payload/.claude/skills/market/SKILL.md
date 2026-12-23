---
name: market
description: Bring the app to market ("/market", "get users", "pricing"): positioning, the landing page, the channels, as cards. Never spends money or publishes.
tier: build
disable-model-invocation: true
---

# /market [positioning | pricing | page | convert | ads | launch | review]

The kit's guide is `docs/market/GROWTH.md`, read by the section; the project's answers live in `docs/market/MARKET.md`.
- With no part named, start where `docs/market/MARKET.md` is still empty, in `docs/market/GROWTH.md`'s order.
- One part per message; stop for the owner after each.

## 0. Only when it is wanted

- For `project.audience` other than `customers`: say in one line that marketing is optional for this project, and stop unless
  the owner goes on. An internal tool may still want a short "how to start" page: offer that.
- **Start the market stage** when `docs/market/` is not there yet: `node workflow/tools/stage.mjs --enter market` brings the
  guide and the project's market page. Say so in one line.

## 1. What we know

Read `docs/PRODUCT.md` (the problem, the first users, how we will know it worked) and `docs/market/MARKET.md`. An empty
`docs/PRODUCT.md`: run `/shape` first; marketing a product without its problem written down is guessing.

## 2. positioning

Draft the five answers (`docs/market/GROWTH.md`, *Positioning*) from `docs/PRODUCT.md` and what the owner says, with two or
three headline options and the button's words. Ask where the answers are thin: who the real alternative is, in users' words.
Write the chosen ones in `docs/market/MARKET.md`.

## 3. pricing

The model and the price, from the value and the alternatives. Look up the payment providers' fees that day. Say what it means
per month at 10, 100 and 1,000 users, with the running costs (servers, AI calls) taken off.

## 4. page

The landing page's text, from the positioning: the headline, three benefits, how it works, questions, and the footer links.
- Building it is a card (`/idea`; type `ui` when the ui module is installed, so `/ui` draws it first).
- When it is up: `npm run launch-check -- <address>`, and explain each line; its problems become part of that card.

## 5. The funnel

Which analytics tool (`docs/market/GROWTH.md`, *Analytics*: cookieless unless the owner chooses otherwise, and never on pages
with sensitive data), which steps are counted, and the goals: the table in `docs/market/MARKET.md`. Setting it up is a card.

## 6. convert

From the funnel table, the step where most people drop off (ask the owner for the numbers when the table is empty). For that
step, three to five ideas from `docs/market/GROWTH.md`, *Converting*, fitted to this product: a feature, an onboarding change, a
page change, an email. For each: the step it should move, a guess of how much, the effort, and how it will be measured.

Look at the product itself for the ideas: the first screens a new user sees (`npm run map -- --find` the sign-up and first-use
parts; with the ui module, the screenshots). On a yes, each becomes a card (`/idea`, labelled with its value). No dark
patterns, ever.

## 7. ads

Only once the page converts at a known rate.
- The channel that fits the users.
- For Google Ads Search: the keyword groups, the negatives, two ads per group, the daily budget, the stop rule, and conversion
  tracking with Consent Mode (`docs/market/ADS.md`, *Google Ads*: from the kit's library, `npm run library -- --show ads` to read
  it, `--add ads` on the owner's yes).
- AdSense only for a content site with free traffic, never on the app or on sensitive pages.
- Check the platform's policy for the product's category (health has its own), and say what it forbids.

The owner creates the account, enters the card and presses start: you never hold the spending rights.

## 8. launch

The checklist from `docs/market/GROWTH.md`, held against the real state: each box with its proof (a command's output, a link,
a date), or a card for what is missing. The launch day, the places, the posts and the emails are drafted for the owner to send.

## 9. review

Monthly, or `/market review`. The owner pastes or exports the numbers (analytics, ads, sign-ups, payments).
- Fill the funnel table, and the cost to win a user against what one brings in.
- Per channel: keep, change or stop, with the reason.
- One line per lesson in *What we learned*. Every change becomes a card.

## Always

- Every claim in a text that goes out is checked by the owner: what the product really does, prices, and anything about
  health (EU health-claims rules; an app that diagnoses or treats can be a medical device).
- No personal data of real users in drafts, prompts or reports: counts only.
- No commit from this skill: `docs/market/MARKET.md` goes in with the next card's commit.
