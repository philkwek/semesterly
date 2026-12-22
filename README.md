# Semesterly

A semester planner for NUS / NTU / SMU students. It replaces the Notion "NUS To-Do" database with an app that understands teaching weeks, recess week, timetables and Canvas.

- **Today**: today's classes, focus list, overdue and due-soon work, this week at a glance, progress per module.
- **Tasks**: quick add in plain language (`CS2040S PS3 due fri 2359 !2`), filters, grouping by due date, module or teaching week, subtasks, grade weight.
- **Calendar**: month, week and agenda views showing deadlines and classes, labelled with teaching weeks (W1…W13, Recess, Reading, Exams).
- **Modules**: one page per module with its tasks, timetable and automations.
- **Automations**: weekly rules ("watch lecture recording every Tue, weeks 1–13") that create a task for every teaching week and skip recess week. If you delete one occurrence it stays deleted.
- **NUSMods import**: paste your NUSMods share link to get your modules, classes and default weekly reminders (watch lecture recordings, prepare tutorials).
- **Canvas sync**: assignments, quizzes and (optionally) calendar events from Canvas. New items wait in a review list until you add, merge or dismiss them, and likely duplicates of your tasks are pointed out. It also marks work done once you've submitted it on Canvas.
- **Works offline / installable**: add to home screen on your phone (PWA). Supports light and dark mode.
- **Backup**: export and import everything as JSON.

## Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. `npm run dev` always runs in **local mode** with a seeded demo semester (5 modules, timetable, overdue/due-today/upcoming tasks, automations) stored in this browser's `localStorage`, so it never touches your Firebase data. To test Firebase during `next dev`, set `NEXT_PUBLIC_USE_FIREBASE_IN_DEV=1` in `.env.local`. Without Firebase config the app runs in local mode: data lives in this browser only. Settings → Setup walks you through semester → NUSMods → Canvas.

```bash
npm test          # vitest: domain logic, data layer, integrations
npm run typecheck
npm run lint
```

## Turn on Firebase (sync between phone and laptop)

1. In the [Firebase console](https://console.firebase.google.com), create a project (the free Spark plan is enough).
2. **Build → Authentication → Get started → Sign-in method → Google → Enable.**
3. **Build → Firestore Database → Create database** (production mode, region `asia-southeast1`).
4. **Project settings → Your apps → Web app (`</>`)**: register an app and copy the config values.
5. `cp .env.example .env.local` and fill in the `NEXT_PUBLIC_FIREBASE_*` values.
6. Publish the security rules: paste [`firestore.rules`](firestore.rules) into Firestore → Rules → Publish, or run `npx firebase-tools deploy --only firestore:rules`.
7. When you deploy, add your domain under **Authentication → Settings → Authorized domains**.

Restart `npm run dev`. The Account section in Settings now shows "Sign in with Google". Data is stored per user at `users/{uid}/…` and is cached offline on each device.

> Local-mode data does not move to Firebase by itself. Use **Settings → Data → Export backup** before switching, then **Import backup** after signing in.

## Push notifications (phone reminders while the app is closed)

Needs Firebase mode. Full design: `docs/push-notifications-plan.md`.

1. `npx web-push generate-vapid-keys`, then set in Vercel: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:` you), `CRON_SECRET` (any long random string), and
   `FIREBASE_SERVICE_ACCOUNT_BASE64` (Firebase console → Project settings → Service accounts →
   Generate new private key, then `base64 -i key.json | tr -d '\n'`).
2. On [cron-job.org](https://cron-job.org) (free), create a job that sends a GET request to
   `https://your-app.vercel.app/api/push/dispatch` every minute, with the header
   `Authorization: Bearer <CRON_SECRET>`. Turn on failure notifications.
3. `firebase deploy --only firestore:indexes`.
4. iPhone (iOS 16.4+): Safari → Share → Add to Home Screen, open it from the icon, then
   Settings → Notifications → Turn on for this device → Send test notification.

## Deploy

Hosted on **Vercel** ([vercel.json](vercel.json) pins serverless functions for `/api/canvas/*`, `/api/nusmods`, and `/api/version` to Singapore `sin1`):

1. Import the repository in Vercel (Next.js 16 is auto-detected) and add the 6 `NEXT_PUBLIC_FIREBASE_*` environment variables.
2. Pushing to `main` deploys automatically via Vercel's GitHub integration; GitHub Actions ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)) runs `typecheck`, `lint`, and `test`.
3. Add your Vercel domain (e.g. `*.vercel.app`) under **Firebase Console → Authentication → Settings → Authorized domains**.

Firebase is used only for Authentication and Cloud Firestore (the free Spark plan is sufficient).

## Canvas

Canvas → Account → Settings → **+ New Access Token**. Paste the token in Settings → Canvas, press **Verify**, then **Sync now**. Courses are matched to modules by code (e.g. `CS2040S`). You can change the mapping or ignore a course. Sync runs automatically when the app opens if the last sync was over 30 minutes ago.

The token is saved with your data (Firestore, readable only by you, or localStorage in local mode). It is sent only to this app's own `/api/canvas/*` routes, which call Canvas for you because Canvas blocks requests straight from the browser. It is never logged.

## How it's built

| Area | Where |
|---|---|
| Domain model (contract) | `src/lib/types.ts`, `src/data/contract.ts` |
| Academic weeks, recurrence engine, quick-add parser, NUSMods/Canvas mapping | `src/lib/*.ts` (all unit-tested) |
| Data layer: localStorage or Firestore, behind one `useData()` hook | `src/data/` |
| Canvas / NUSMods server routes | `src/app/api/`, `src/lib/server/` |
| Background runtime: automations, deadline notifications, Canvas auto-sync | `src/components/shell/AppRuntime.tsx` |
| UI kit and app shell | `src/components/ui/`, `src/components/shell/` |
| Screens | `src/app/*/page.tsx`, `src/components/{tasks,today,calendar,modules,automations,settings}/` |

Stack: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Firebase v13, date-fns, lucide icons, vitest.

## Known limits / ideas

- Reminders while the app is closed need Firebase mode and the push setup above. In local mode they show only while the app is open.
- Canvas announcements and module files are not imported yet.
- No calendar feed (.ics) export to Google/Apple Calendar yet.
