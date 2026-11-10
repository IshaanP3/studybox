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

```bash
npm install
```

### API keys

StudyBox uses four free services. Copy `.env.example` to `.env` and fill in your own keys:

| Variable                          | Used for                          | Get one at                                      |
| --------------------------------- | --------------------------------- | ----------------------------------------------- |
| `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` | Walking times                     | https://mapsplatform.google.com/maps-demo-key/  |
| `EXPO_PUBLIC_MTD_API_KEY`         | Live buses and departures         | https://mtd.dev/account/keys                    |
| `EXPO_PUBLIC_DEEPGRAM_API_KEY`    | Voice input on the mic button     | https://console.deepgram.com                    |
| `EXPO_PUBLIC_GEMINI_API_KEY`      | Reading photos, cleaning up notes | https://aistudio.google.com/apikey              |

`.env` is ignored by git, so your keys never reach GitHub. Restart the dev server after changing it. The app still opens without keys; only the features that need them stop working.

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
