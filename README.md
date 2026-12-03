# StudyBox

StudyBox is an iPhone app that plans a college student's day, so you don't have to check five apps every morning. I built it for my own life at the University of Illinois as my CS 124 independent project.

## What it does

- **Day:** tells you when to wake up and when to leave for your first class, from your own prep time and either the walking time (Google Maps) or the next MTD bus. During the day it switches to your next class, with a leave-by countdown from where you are now.
- **Classes:** your weekly schedule, typed in or imported from your phone's calendar or an `.ics` file.
- **Map:** live MTD buses and stop departures. Pick a bus and follow the trip step by step.
- **To-Do:** a homework checklist built from what's due on Canvas. Add to-dos and events by typing, by voice, or from a photo, plus a study timer for each course.
- **Dorm:** the closest dining hall and its menus, your favorite foods, Dining Dollars, a laundry timer, and hall info.
- Liquid Glass styling on iOS 26.

[PLAN.md](PLAN.md) has the full plan, the decisions behind it, and the history of how it was built.

## Built with

[Expo](https://expo.dev) SDK 58 (React Native + TypeScript) and Expo Router, run on the phone through the Expo Go app. Tests use Jest and React Native Testing Library.

## Setup

You need [Node.js](https://nodejs.org) 20 or newer, and Expo Go on your iPhone with Expo SDK 58 support (currently the TestFlight beta of Expo Go).

Get the code and install its packages:

```bash
git clone https://github.com/IshaanP3/studybox.git
cd studybox
npm install
```

### API keys

StudyBox uses four free services. Copy `.env.example` to `.env`:

```bash
cp .env.example .env              # Mac or Linux
Copy-Item .env.example .env       # Windows PowerShell
```

Then fill in your own keys:

| Variable                          | Used for                                       | Get one at                                     |
| --------------------------------- | ---------------------------------------------- | ---------------------------------------------- |
| `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` | Walking and bus directions, saved-place lookup | https://mapsplatform.google.com/maps-demo-key/ |
| `EXPO_PUBLIC_MTD_API_KEY`         | Live buses and departures                      | https://mtd.dev/account/keys                   |
| `EXPO_PUBLIC_DEEPGRAM_API_KEY`    | Voice input on the mic button                  | https://console.deepgram.com                   |
| `EXPO_PUBLIC_GEMINI_API_KEY`      | Reading photos, cleaning up notes              | https://aistudio.google.com/apikey             |

`.env` is ignored by git, so your keys never reach GitHub. Restart the dev server after changing it. The app still opens without keys; only the features that need them stop working.

### Canvas

Canvas homework needs no key in `.env`. In the app, tap the gear on the Day tab to open Settings, and paste your Canvas Calendar Feed link (in Canvas: Calendar, then Calendar Feed). Once it's connected, you can also add a Canvas access token there, which checks off work you turn in and flags missing work.

## Run

```bash
npx expo start
```

Scan the QR code with the iPhone camera to open StudyBox in Expo Go. The phone and computer must be on the same Wi-Fi network. If they can't reach each other (campus Wi-Fi often blocks this), use a tunnel instead:

```bash
npx expo start --tunnel
```

## Check

```bash
npm test
npx tsc --noEmit
npx expo lint
```

`npm test` never reaches the internet. To check that the real services (weather, dining, MTD, Google Maps, Gemini) still answer the way the app expects, using the keys in `.env`:

```bash
npm run test:live
```

Checks whose key is missing are skipped.

## Checking screens in a browser

StudyBox is an iPhone app, but its screens can also be looked at in a browser, which is handy for checking a layout without the phone:

```bash
npm run web:build
npm run web:serve
```

Then open http://localhost:8765 and pick **Try with sample data**. A few small `.web.tsx` files stand in for iPhone-only parts; the iPhone never loads them.

What doesn't work in the browser:

- **MTD buses and dining hours:** the browser blocks MTD's and University Housing's sites, so there are no live bus times, and Dorm says it couldn't load dining hours.
- **iPhone icons:** they draw nothing, so some buttons (like Send feedback) are empty circles.
- **The map:** the Map tab and the small route map are grey placeholders.
- **Liquid Glass:** cards are plain, and the tab bar is a simple one with text labels.
- **Date and time pickers:** they're blank; edit dates on the phone.
- **Notifications and the iPhone calendar.**

The build in `dist/` contains the API keys from `.env`, so it stays out of git. Delete it when you're done, and never put it online.
