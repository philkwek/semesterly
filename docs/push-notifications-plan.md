# Push notifications for the installed PWA — plan

## Goal

Deadline reminders that arrive on a phone **when Semesterly is closed**. Today
`DeadlineNotifier` (`src/components/shell/AppRuntime.tsx`) only fires `new Notification()`
while a tab is open, and there is no service worker.

## Constraints

- **iOS**: Web Push works only on iOS/iPadOS 16.4+ and only for a PWA added to the Home
  Screen. Permission must be requested from a user tap. Android Chrome works in browser or installed.
- **Data**: real push needs a server that knows what is due. Only Firebase mode (signed in)
  can push; local mode (data in localStorage) keeps today's in-tab reminders.
- **Scheduling**: Vercel Hobby crons run once a day at most, which is too coarse. Something must call
  a dispatch endpoint every minute. Default: a cron-job.org job (free). GitHub Actions
  was tried first and removed: its scheduled runs were 2.5 to 8.5 hours apart. Vercel Pro users can
  use `vercel.json` `crons` instead, since the endpoint
  accepts the same `Authorization: Bearer $CRON_SECRET` header that Vercel Cron sends.
- **Firestore cost**: the dispatcher must not scan every task on every run. The client
  pre-computes one small reminder doc per upcoming task, and the server queries only those
  that are due.

## Architecture

```
 client (phone/desktop)                         server (Vercel)                 scheduler
 ──────────────────────                         ───────────────                 ─────────
 public/sw.js  ◀──── Web Push (VAPID) ─────────  /api/push/dispatch  ◀── GET ──  cron-job.org
   push → showNotification                         │ firebase-admin               every minute
   notificationclick → open /tasks?task=<id>       │ collectionGroup("reminders")
                                                   │   sent==false, fireAt<=now
 Settings ▸ "Enable push" ── writes ──▶ users/{uid}/pushSubscriptions/{hash(endpoint)}
 ReminderSync (AppRuntime) ── writes ─▶ users/{uid}/reminders/{taskId}
                                        { fireAt(ms), title, body, url, tag, sent }
 /api/push/test (Firebase ID token) ──▶ sends a test push to the caller's devices
```

### Data model (all under `users/{uid}/`, so the existing rules already cover them)

| Collection | Doc id | Fields |
|---|---|---|
| `pushSubscriptions` | first 32 hex of SHA-256(endpoint) | `endpoint`, `keys {p256dh, auth}`, `userAgent`, `createdAt`, `lastSeenAt` |
| `reminders` | task id | `taskId`, `title`, `body`, `url`, `tag` (`${taskId}@${due}`), `fireAt` (epoch ms), `due`, `sent` (bool), `sentAt?` |

Index in `firestore.indexes.json`: collection-group `reminders` on (`sent` ASC, `fireAt` ASC).

### Reminder rules (pure function `computeReminders`)
- One reminder per task with `due`, `status !== "done"`, `kind !== "event"`, and
  `fireAt = due − notifyMinutesBefore` still in the future (or within the last 10 min).
- Title `"<CODE> · <task title>"` (or the task title), body `"Due <formatDue>"`, url `/tasks?task=<taskId>`, which opens that task.
- Settings `notifyMinutesBefore === 0` → no reminders (all deleted).
- The sync diffs against the existing reminder docs: upsert changed ones (resetting `sent`
  if `fireAt` changed), delete ones whose task is gone or done. It never rewrites unchanged docs.

### Dedupe
Push and the in-tab notifier use the same `tag` (`${taskId}@${due}`), so the OS replaces
rather than stacks. `DeadlineNotifier` also skips when this device holds a push subscription
(localStorage flag `semesterly:push-device`).

## Work breakdown (delegated to OpenCode workers, disjoint files)

| # | Worker task | Files |
|---|---|---|
| 0 | *(orchestrator)* install `web-push`, `firebase-admin`, `@types/web-push`; generate VAPID keys into `.env.local` | `package.json`, lockfile |
| 1 | Service worker + browser push helpers + `sw.js` headers | `public/sw.js`, `src/lib/push/client.ts` (+test), `next.config.ts` |
| 2 | Reminder computation + client Firestore store + index | `src/lib/push/reminders.ts` (+test), `src/data/pushStore.ts`, `firestore.indexes.json`, `firebase.json` |
| 3 | Server: admin SDK, web-push sender, dispatcher, API routes, scheduler | `src/lib/server/firebaseAdmin.ts`, `src/lib/server/push.ts`, `src/lib/server/dispatch.ts` (+test), `src/app/api/push/dispatch/route.ts`, `src/app/api/push/test/route.ts`, `.env.example` |
| 4 | UI + runtime wiring (after 1–3 land) | `src/components/settings/AppearanceSection.tsx` → new `NotificationsSection.tsx`, `src/components/shell/AppRuntime.tsx` |
| 5 | *(orchestrator)* review, typecheck, lint, tests, build, browser check; README setup | `README.md` |

Checks for every worker: `npx tsc --noEmit`, `npm test`.

## Setup the user must do (cannot be automated here)

1. Vercel env vars: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
   (`mailto:` address), `FIREBASE_SERVICE_ACCOUNT_BASE64` (Firebase console ▸ Project settings ▸
   Service accounts ▸ Generate key, then `base64` it), `CRON_SECRET`.
2. cron-job.org job: GET `/api/push/dispatch` every minute with `Authorization: Bearer <CRON_SECRET>`.
3. Deploy the index: `firebase deploy --only firestore:indexes`.
4. On iPhone: Share ▸ Add to Home Screen, open from the icon, Settings ▸ Enable push.

## Testing
- Unit: `computeReminders`, diffing, `urlBase64ToUint8Array`, dispatcher with fake store/sender
  (sends, marks sent, deletes 404/410 subscriptions, skips stale > 6 h).
- Manual: Chrome desktop (DevTools ▸ Application ▸ Push), Android Chrome, iOS 16.4+ home-screen app
  with "Send test notification".
