# Semesterly — Site Copy Extract

All user-facing writing, grouped by area, with source file locations.
Dynamic strings are shown with `{}` placeholders.

---

## Global / Metadata / Shell

**`src/app/layout.tsx`**
- Title: `Semesterly`
- Description: `Keeping up with school made easy.`
- Application name: `Semesterly`
- Apple web app title: `Semesterly`

**`src/app/manifest.ts`**
- Name: `Semesterly`
- Short name: `Semesterly`
- Description: `Keeping up with school made easy.`

**`src/components/shell/AppShell.tsx`**
- Brand: `semesterly`
- Skip link: `Skip to content`
- Primary nav: `Today`, `Tasks`, `Calendar`, `Modules`, `Automations`, `Settings`
- New task button: `New task` (aria-label: `New task`, `Semesterly home`)
- Mobile + button aria-label: `New task`

**`src/components/shell/UpdatePrompt.tsx`**
- `New version available` (mobile: `New version`)
- Button: `Update`
- Dismiss aria-label: `Dismiss`

**`src/components/shell/AppRuntime.tsx`**
- In-tab notification title: `{module.code} · {task.title}` / `{task.title}`
- In-tab notification body: `Due today at {HH:mm}` / `Due tomorrow at {HH:mm}` / `Due {Weekday} at {HH:mm}` / `Due {d MMM} at {HH:mm}`

**`src/components/shell/AppRuntime.tsx` + `src/lib/push/reminders.ts` (push notifications)**
- Push title (deadline): `{module.code} · {task.title}` / `{task.title}`
- Push body (deadline): `Due today at {HH:mm}` / `Due tomorrow at {HH:mm}` / `Due {Weekday} at {HH:mm}` / `Due {d MMM} at {HH:mm}`
- Push click destination: `/tasks`
- Test push title: `Semesterly`
- Test push body: `Push notifications are working.`
- Test push click destination: `/settings`
- Service worker fallback title: `Semesterly`

**`src/lib/push/client.ts` (user-visible via toasts/notices)**
- `Push subscription is missing endpoint or keys`
- `Push notifications are not supported in this browser`
- `Notification permission was not granted`

**`src/components/settings/...` / shared settings nav**
- Section nav labels: `Account`, `Semester`, `NUSMods`, `Canvas`, `Customisation`, `Notifications`, `Data`

---

## Today (Home)

**`src/components/today/TodayHeader.tsx`**
- Greeting titles: `Good morning`, `Good afternoon`, `Good evening`
- Subtitle: `{weekday, d Month} · {Week N / Recess Week / ...}` (or date only)

**`src/components/today/TodayOnboarding.tsx`**
- Title: `Set up your semester`
- Description: `Tell Semesterly which semester you're in and it will combine your timetable, deadlines and weekly work in one place.`
- Feature 1 title: `NUSMods timetable import`
- Feature 1 description: `Paste your NUSMods share link to pull in classes, venues and weekly lessons.`
- Feature 2 title: `Canvas sync`
- Feature 2 description: `Import assignments and deadlines from your Canvas modules.`
- Feature 3 title: `Weekly automations`
- Feature 3 description: `Auto-create lecture, tutorial and problem set reminders for each teaching week.`
- CTA: `Set up your semester`

**`src/components/today/WeekStrip.tsx`**
- Section title: `This week`
- Link: `Open calendar`
- Day aria-label: `{EEEE d MMMM} — {n} task(s) due. Open day view.`
- Empty line: `No deadlines this week.`

**`src/components/today/ClassesCard.tsx`**
- Section title: `Today's classes`
- Count: `{n} class/classes`
- Empty title: `No classes today 🎉`
- Empty description: `Enjoy the free day :)`
- Badges: `Now`, `Next`
- Venue fallback: `Venue TBC`

**`src/components/today/FocusCard.tsx`**
- Section title: `Focus`
- Right label: `Pinned for today`
- Empty title: `Nothing in focus yet`
- Empty description (suggestions exist): `Add a suggested task below, or pin any task from its menu.`
- Empty description (no suggestions): `Pin tasks you want to work on today from their menu.`
- Sub-label: `Add to focus`
- Tooltip: `Add "{task.title}" to today's focus · {due}`

**`src/components/today/TaskSections.tsx`**
- Overdue section title: `Overdue`
- Overdue side label: `Do these first`
- Empty: `Nothing overdue` / `You are all caught up.`
- Due today title: `Due today`
- Empty: `Nothing due today`
- Coming up title: `Coming up`
- Side label: `Next 7 days`
- Empty: `Nothing on the horizon` / `No deadlines in the next 7 days.`

**`src/components/canvas/` (Canvas review)**
- Card title and sheet title: `New from Canvas`
- Card summary: `{n} item(s) to review`; when some are flagged, `{n} may already be in your tasks`
- Card button: `Review`
- Sheet description: `Nothing is added to your tasks until you choose.`
- AI check running: `Checking for similar tasks…`
- Groups: `Possible duplicates`, `Upcoming`, `Past or submitted`
- Duplicates helper: `Same work? Merge them. Your task keeps its details, gets any missing ones from Canvas, and is marked done when you submit.`
- Side-by-side labels: `Your task` (left), `From Canvas` (right, with `Edit` / `Close`); badges `Done`, `Submitted`
- Edit area notes labels: `Notes to add` (AI summary), `Canvas summary (merging keeps your own notes)` (when the matching task has notes), `Canvas description (not added to notes)` (raw description without one)
- Flagged buttons: `Merge`, `Add as separate`, `Dismiss`
- Group buttons: `Select all`, `Clear`
- Footer: `Dismiss {n}`, `Add {n} task(s)`
- Badge: `Submitted`; no module `No module`; no due date `No date`
- Empty: `All caught up` / `New Canvas items will show up here.`
- Toasts:
  - `Added {title}` / `Added {n} tasks`
  - `Merged with {task title}` with `Undo`
  - `Dismissed {title}` / `Dismissed {n} items` with `Undo`
  - `Could not add tasks`, `Could not merge`, `Could not dismiss` / `Please try again.`

**`src/components/today/ModuleProgress.tsx`**
- Section title: `Module progress`
- Side label: `Due by Sunday`
- Empty title: `No modules yet`
- Empty description: `Add modules in Settings or import your timetable to track progress here.`
- Ring aria-label: `{code}: no tasks due yet` / `{code}: {done} of {total} tasks done`

---

## Tasks

**`src/app/tasks/page.tsx`**
- Page title: `Tasks`
- Subtitle (loading): `Loading your tasks…`
- Subtitle (no semester): `No active semester yet`
- Subtitle (default): `{open} open · {dueThisWeek} due this week`
- Empty state (no semester): `Set up a semester first`
- Description: `Tasks belong to a semester. Add or pick one in Settings to get started.`
- Button: `Go to Settings`
- Header button: `New task`
- Empty title (filtered): `No tasks match`
- Empty description (filtered): `Try another search or clear the filters.`
- Empty title (unfiltered): `No tasks yet`
- Empty description (unfiltered): `Add your first task — press N on desktop or tap the + button.`

**`src/components/tasks/TaskFilters.tsx`**
- Search placeholder: `Search tasks…`
- Search aria-label: `Search tasks`
- Clear search aria-label: `Clear search`
- Kind menu default: `All kinds`
- Kind aria-label: `Filter by kind: {label}`
- Module chip: `All modules`
- Status tabs: `Open`, `Done`, `All`
- Group tabs: `Due`, `Module`, `Week`

**`src/components/tasks/TaskList.tsx`**
- Default empty title: `No tasks yet`
- Default empty description: `Add your first task to get started.`
- Bucket labels: `Overdue`, `Today`, `Tomorrow`, `This week`, `Next week`, `Later`, `No date`
- Group fallback: `No module`
- Group fallback: `Scheduled`
- Completed toggle: `Completed ({n})`

**`src/components/tasks/TaskEditor.tsx`**
- Title (new): `New task`
- Title (edit): `Edit task`
- Title placeholder: `What needs to be done?`
- Title required error: `Title is required.`
- Canvas notice: `Synced from Canvas. Your edits are kept, and other details stay up to date.`
- Linked task notice: `Linked to Canvas. Your details stay as they are, and it's marked done when you submit in Canvas.` / for events `Linked to Canvas. Your details stay as they are.`
- Automation notice: `Created by automation · {titleTemplate}` / `Created by automation`
- Labels: `Module`, `Due`, `Type`, `Priority`, `Status`, `Grade weight`, `Link`, `Subtasks`, `Notes`
- Module none: `No module`
- Date pills: `No date`, `All day`
- Status options: `To do`, `Doing`, `Done`
- Focus pill: `Focus today`
- Grade hint: `% of final grade`
- Grade placeholder: `e.g. 15`
- Link placeholder: `https://…`
- Subtask placeholder: `Add a subtask…`
- Add button: `Add`
- Notes placeholder: `Notes, links, reminders…`
- Subtask aria: `Mark "{name}" as done/not done`, `Remove subtask {name}`
- Footer buttons: `Delete`, `Cancel`, `Save`

**`src/components/tasks/QuickAddSheet.tsx`**
- Sheet title: `Quick add`
- Input placeholder: `CS2040S PS3 due fri 2359 !2`
- Input aria-label: `Quick add task`
- Preview fallback title: `New task`
- Hint: `Try: CS2040S PS3 due fri 2359 !2`
- Empty (no semester): `No active semester yet`
- Description: `Set up or pick a semester in Settings before adding tasks.`
- Button: `Go to Settings`
- Footer buttons: `More options`, `Add task`
- Toast success: `Added · {title}`
- Toast error: `Could not add task` / `Please try again.`

**`src/components/tasks/TaskRow.tsx`**
- Menu items: `Focus today`, `Remove from Today`, `Duplicate`, `Delete`
- Aria labels: `Mark "{title}" as done/not done`, `{Priority} priority`, `Actions for {title}`
- Tooltips: `{n} of {m} subtasks done`, `Grade weight`, `Open in Canvas`, `Synced from Canvas`, `Created by automation`, `Imported from NUSMods`

**`src/components/tasks/useTaskActions.ts`**
- Toasts:
  - `Completed · {title}` (action: `Undo`)
  - `Deleted · {title}` (action: `Undo`)
  - Duplicate title: `{title} (copy)`

---

## Calendar

**`src/components/calendar/ScheduleView.tsx`**
- View tabs: `Month`, `Week`, `Agenda`
- Title (month): `{Month yyyy}`
- Title (week): date range; subtitle: `{Week N} · {semester}`
- Title (agenda): `Agenda`
- Subtitle: `Next 30 days until {d MMM}`
- Nav: `Today`; aria labels: `Previous month`, `Previous week`, `Previous 30 days`, `Next month`, `Next week`, `Next 30 days`
- Toggle: `Show classes`
- No-semester banner: `No active semester yet — week labels and classes will appear once you set one up.`
- Link: `Set up semester`

**`src/components/calendar/MonthView.tsx`**
- Weekday headers: `Mon Tue Wed Thu Fri Sat Sun`
- Cell aria-label: `{EEEE d MMMM yyyy}, {n} item(s)`
- Overflow: `+{n} more`
- Panel heading: `Today` or weekday name
- Panel date: `{d MMMM yyyy} · {Week N}`
- Button: `Add task`
- Empty: `Nothing on this day` / `Add a task to plan it.`

**`src/components/calendar/AgendaView.tsx`**
- Day headings: `Today · {EEE d MMM}`, `Tomorrow · ...`, `Yesterday · ...`, plain `EEE d MMM`
- Empty: `Nothing coming up`
- Description: `No classes or deadlines in the 30 days from {d MMM yyyy}.`
- Button: `Add task`

**`src/components/calendar/WeekView.tsx`**
- Row label: `All day`
- Empty line: `Nothing scheduled. Use the + button to add a task.`
- Class block fallback venue logic: venue or `Venue TBC` (via ClassRow)
- Tooltips: `{code} · {title} · {HH:mm}–{HH:mm}`, `{title} · due {HH:mm}`

**`src/components/calendar/CalendarItemRows.tsx`**
- Venue fallback: `Venue TBC`
- Class title format: `{lessonType} · {venue}`

---

## Modules

**`src/app/modules/page.tsx`**
- Title: `Modules`
- Subtitle (loading): `Your courses this semester.`
- Subtitle (no semester): `No active semester yet`
- Subtitle (default): `{semester.name} · {n} modules`
- Empty (no semester): `Set up a semester first`
- Description: `Modules belong to a semester. Add or pick one in Settings to get started.`
- Buttons: `Go to Settings`, `Add module`, `Import from NUSMods`
- Empty (no modules): `No modules yet` / `No active modules`
- Description: `Import your timetable from NUSMods or add modules manually.`
- Automations banner title: `Weekly automations`
- Banner description: `Turn lectures, tutorials and readings into weekly tasks automatically — no more adding them by hand.`
- Archived toggle: `Archived ({n})`
- Restore button: `Restore`
- Toast: `Restored · {code}`, `Could not restore module` / `Please try again.`

**`src/components/modules/ModuleCard.tsx`**
- Open count: `{n} open task(s)`, or `All caught up`
- Credits: `{n} credits`
- Next due: `Next: {due}`, or overdue `{due}`
- No due: `No deadlines`
- Ring aria: `{done} of {total} tasks done`, `No tasks yet`

**`src/components/modules/ModuleEditor.tsx`**
- Sheet title: `Edit module` / `Add module`
- Description: `Update how this module appears across Semesterly.` / `Add a course to this semester.`
- Labels: `Module code`, `Module name`, `Colour`, `Emoji`, `Credits`, `Canvas course ID`
- Placeholders: `CS2040S`, `Data Structures and Algorithms`, `e.g. 🧮`, `4`, `e.g. 12345`
- Hints: `Shown next to the code.`, `Links this module to Canvas for assignment sync. Found in the Canvas course URL.`
- Errors:
  - `Module code is required.`
  - `Module name is required.`
  - `Enter a valid number of credits.`
  - `Use the numeric course ID from Canvas.`
- Colour aria: `Module colour`, `Colour {name}`
- Buttons: `Cancel`, `Save changes`, `Add module`
- Toasts: `Updated · {code}`, `Added · {code}`, `Could not save module` / `Please try again.`

**`src/app/modules/[id]/page.tsx`**
- Not found header: `Module not found`
- Empty title: `We couldn’t find that module`
- Description: `It may have been deleted, or it belongs to a semester that isn’t active right now.`
- Button: `Back to modules`
- Back link: `All modules`
- Badge: `Archived`
- Buttons: `Edit`, `Add task`, `Cancel`, `Delete module`, `Archive module`
- Tabs below 1280px: `Tasks`, `Notes`, `Timetable`, `Automations`; from 1280px: `Tasks & notes`, `Timetable`, `Automations`; aria: `Module sections`
- Stats: `{n} credits`, `{n} open task(s)`, `{n} class(es)`, `{n} automation(s)`
- Task summary: `No tasks yet` / `{open} open · {done} done`
- Empty: `No tasks for {code} yet`
- Description: `Add a task or set up an automation for weekly work.`
- Menu: `Restore module`, `Archive module`, `Delete module`
- Delete sheet title: `Delete {code}?`
- Delete body: `This permanently deletes {code} together with its {n} task(s), {n} automation(s), {n} class slot(s) and {n} note(s).` When the notepad has content, the list ends `, {n} note(s) and its notepad.` `This cannot be undone.`
- Archive sheet title: `Archive {code}?`
- Archive body: `Archived modules are hidden from your modules list. Their tasks, timetable, automations and notes are kept, and you can restore the module at any time.`
- Toasts:
  - `Restored · {code}`, `Could not restore module` / `Please try again.`
  - `Deleted · {code}`
  - `Archived · {code}` (action: `Undo`)
  - `Could not delete module` / `Could not archive module` + `Please try again.`
- Menu aria: `Actions for {code}`

**`src/components/notes/ModuleNotepad.tsx`**
- Buttons: `Done`; edit icon aria: `Edit notes`
- Clip toggle: `Show more`, `Show less`
- Editor and empty placeholder: `Add notes`; aria: `Notepad`

**`src/components/notes/MarkdownEditor.tsx`**
- Mode tabs: `Write`, `Preview`; aria: `Note mode`

**`src/components/notes/FormatToolbar.tsx`**
- Toolbar aria: `Formatting`
- Buttons (aria and tooltip): `Bold`, `Italic`, `Strikethrough`, `Heading 1`, `Heading 2`, `Heading 3`, `Bullet list`, `Numbered list`, `Task list`, `Quote`, `Inline code`, `Code block`, `Link`

**`src/components/notes/livePreview.ts`**
- Checkbox aria: `Mark as done`, `Mark as not done`

**`src/components/notes/NotesList.tsx`**
- Group header: `Notes`
- Buttons: `Scan notes` (when AI is on), `New note`
- Search placeholder: `Search notes…`; aria: `Search notes`
- Sort: label `Sort by:`; options `Recently edited`, `Date created`; aria: `Sort notes by`
- Row fallback title: `Untitled note`
- Row meta: `Week {n}`, `Edited {d MMM}` (`Created {d MMM}` when sorted by date created)
- Row menu: `Duplicate`, `Download as Markdown`, `Delete`; aria: `Actions for {title}`
- Select mode: toggle `Select` / `Done`; `{n} selected`, `Select all` / `Clear`, `Download`, `Delete`; group aria: `Selected notes`; checkbox aria: `Select {title}`
- Downloading several notes saves `{code} notes.zip`
- Empty: `No notes yet` / `Write down hints, checklists or exam details for this module.`
- No results: `No notes match` / `Try another search.`
- Toasts:
  - `Deleted · {title}` / `Deleted · {n} notes` (action: `Undo`)
  - `Duplicated · {title}`
  - `Could not create note` / `Could not duplicate note` / `Could not delete note(s)` / `Could not restore note(s)` + `Please try again.`
- Duplicated note title: `{title} (copy)`

**`src/components/notes/NoteScanSheet.tsx`**, **`src/components/notes/useNoteScan.ts`**
- Title: `Scan notes`; description: `{code} · {name}`
- Buttons: `Add pages`, `Create note`, `Try again` (failed page); aria: `Add pages to scan`, `Remove page {n}`
- Privacy note: `Photos are sent to the AI service to be read. Semesterly doesn't keep them.`
- Page label: `Page {n}`; status aria: `Reading page`, `Page read`, `Couldn't read page`
- Page errors: `No writing found on this page.`, `Couldn't open this photo. Try a JPEG or PNG.`, `This photo is too large to send`, or the shared AI error
- PDF errors: `Couldn't read this PDF`, `This PDF is password protected`
- Page limit: `You can scan up to {n} pages at a time. Extra pages were skipped.`
- Footer when pages failed: `{n} failed page(s) will be left out.`
- New note title: `Scanned notes · {d MMM}`
**`src/app/modules/[id]/notes/[noteId]/page.tsx`**, **`src/components/notes/useOrganiseNote.ts`**
- Back link: `All notes`
- Dates: `Created {date}`, `Last edited {date}` (`unknown` if unreadable)
- Title placeholder: `Untitled note`; aria: `Note title`
- Week select: `None`, `Week {n}`; aria: `Week`
- Body placeholder: `Start writing…`; aria: `Note body`
- Organise button (when AI is on; in the menu on phones): `Organise`; while running on phones: `Organising…`
- Menu: `Undo organise` (while the organised text is unchanged), `Download as Markdown` (phones), `Duplicate`, `Delete`; aria: `Actions for {title}`
- Organise preview: title `Organised note`; description `Your note stays as it is until you apply this.`; buttons `Cancel`, `Apply`
- Not found: `Note not found` / `It may have been deleted, or it belongs to another module.`; button: `Back to notes`
- Toasts:
  - `Deleted · {title}` (action: `Undo`)
  - `Could not save note` / `Could not delete note` / `Could not restore note` + `Please try again.`
  - `Note organised` (action: `Undo`, after `Apply`)
  - `This note is already organised`
  - `This note is too long to organise`
  - `Your note changed, so it wasn't organised`
  - `Your note has changed since, so it can't be undone`
  - `Could not organise note` / `Your note is unchanged. Please try again.`

**`src/components/modules/TimetableTab.tsx`**
- Header count: `No classes yet` / `{n} weekly class(es)`
- Button: `Add class`
- Empty title: `No classes yet`
- Empty description: `Add your weekly classes to see them here. We'll suggest a reminder for each one.`
- CTA: `Add class slot`
- Suggestions:
  - `Remind me to watch the recording each week`
  - `Remind me to prepare tutorial each week`
  - `Remind me to prepare for lab each week`
  - `Remind me to prepare each week`
- States: `Automation added`, `Adding…`
- Class badge: `Class {n}`
- Menu: `Edit`, `Delete`; aria: `Actions for {lessonType} on {weekday}`
- Toasts: `Class removed` (desc `{lessonType} · {day} {start}–{end}`), `Could not remove class` / `Please try again.`, `Automation added` (desc suggestion label), `Could not add automation` / `Please try again.`

**`src/components/modules/SlotEditor.tsx`**
- Sheet title: `Edit class` / `Add class`
- Description: `{code} · weekly class` / `Weekly class`
- Labels: `Lesson type`, `Class no.`, `Day`, `Starts`, `Ends`, `Venue`, `Weeks`
- Lesson types: `Lecture`, `Tutorial`, `Lab`, `Recitation`, `Sectional Teaching`, `Seminar`, `Workshop`, `Other`
- Placeholders: `e.g. 1`, `e.g. I3-AUD`
- Errors: `Set a start and end time.`, `End time must be after start time.`, `Pick at least one teaching week.`
- Buttons: `Delete`, `Cancel`, `Save changes`, `Add class`
- Toasts: `Class updated` / `Class added` (desc `{lessonType} · {day} {start}–{end}`), `Could not save class` / `Please try again.`

---

## Automations

**`src/app/automations/page.tsx`**
- Title: `Automations`
- Subtitle (loading): `Recurring weekly reminders.`
- Subtitle (no semester): `No active semester yet`
- Subtitle (default): `{n} automation(s) · {n} active` / `Recurring weekly reminders`
- Empty (no semester): `Set up a semester first`
- Description: `Automations generate tasks inside a semester. Add or pick one in Settings to get started.`
- Button: `Go to Settings`
- Button: `New automation`
- Info banner: `Automations create a task for every teaching week.`
- Empty title: `No automations yet`
- Empty description: `Pick a template to add weekly lectures, tutorials and readings for every teaching week.`
- Buttons: `New automation`, `Browse modules`
- Group heading: `No module`

**`src/components/automations/ModuleAutomations.tsx`**
- Header: `No automations yet` / `{n} automation(s)`
- Button: `Add automation`
- Empty title: `No automations for {code} yet`
- Description: `Automate weekly recordings, tutorial prep and problem sets across every teaching week.`

**`src/lib/recurrence.ts` — Rule templates**
- `Watch lecture recording` — `Reminder to watch each lecture recording, due the day after the lecture.` (title: `{code} Lecture {week} recording`)
- `Prepare tutorial` — `Prepare for each tutorial, due when the tutorial starts.` (title: `{code} Tutorial {week} prep`)
- `Weekly problem set` — `A weekly problem set task for each teaching week.` (title: `{code} Problem Set {week}`)
- `Weekly lab` — `A weekly lab task for each teaching week.` (title: `{code} Lab {week}`)
- `Weekly reading` — `A weekly reading task for each teaching week.` (title: `{code} Reading {week}`)
- `Weekly quiz` — `A weekly quiz task for each teaching week.` (title: `{code} Quiz {week}`)

**`src/components/automations/RuleEditor.tsx`**
- Sheet title: `Edit automation` / `New automation`
- Description: `Tasks are generated for every selected teaching week.`
- Step 1 title: `Pick a template` — hint: `Start from a common weekly task, or write your own.`
- Custom template: `Custom` — `Write your own task title and schedule.`
- Step 2 title: `Module & class` — hint: `Pick the module this belongs to, and optionally base the schedule on a class.`
- Labels: `Module`, `Based on class`; options: `No module`, `None`
- Hints: `Pick a module to see its classes.`, `No classes in this module’s timetable yet.`, `Prefills the day, weeks and due time.`
- Step 3 title: `Title & preview` — hint: `Use tokens to add the module code, week number, task number or date.`
- Label: `Title template`; placeholder: `e.g. {code} Lecture {week} recording`
- Error: `Add a title for the generated tasks.`
- Token label: `Insert token:` tokens `{code}`, `{week}`, `{n}`, `{date}`
- Preview label: `Preview`; count `{n} task(s)`
- Empty preview: `Your generated task titles will appear here.`
- No occurrences: `Pick at least one day and week to see generated tasks.`
- Fallback title: `Untitled task`
- Step 4 title: `Schedule` — hint: `Choose which days tasks are due, the time, and the teaching weeks.`
- Label: `Days of week *`; error: `Pick at least one day.`
- Labels: `Due time`, `Task type`, `Priority`, `Weeks`, `Notes`
- Error: `Pick at least one teaching week.`
- Notes placeholder: `Anything to remember for every generated task…`
- Footer: `Cancel`, `Save changes`, `Create automation`
- Toasts: `Automation saved`, `Automation created`, `Could not save automation` / `Please try again.`

**`src/components/automations/RuleRow.tsx`**
- Badge: `Paused`
- Fallback title: `Untitled automation`
- Stats: `{n} generated`, `{n} done`
- Menu: `Edit`, `Duplicate`, `Delete`
- Switch aria: `Pause automation: {title}` / `Enable automation: {title}`
- Menu aria: `Actions for automation: {title}`
- Delete sheet title: `Delete automation?`
- Description: `“{title}” and its weekly schedule will be removed.`
- Checkbox label: `Also delete upcoming tasks created by this automation?`
- Checkbox subtext: `Completed and past tasks are always kept. Uncheck to keep upcoming tasks as normal to-dos.`
- Checkbox aria: `Also delete upcoming tasks created by this automation`
- Buttons: `Cancel`, `Delete automation`
- Toasts:
  - `Automation paused` / `Automation enabled` (desc: example title)
  - `Could not update automation` / `Please try again.`
  - `Automation deleted` (desc: `Upcoming generated tasks were removed.` or example title)
  - `Could not delete automation` / `Please try again.`

**`src/components/automations/WeekPicker.tsx`**
- Presets: `All`, `Odd`, `Even`, `From week 2`, `Clear`
- Count: `{n} of {m} selected`
- Note: `Recess week is skipped automatically.`

**`src/components/automations/format.ts`**
- `No weeks`, `Week {n}`, `Weeks {ranges}`
- `No days`, `{day}`, `{a} & {b}`, `{a}, {b} & {c}`
- Schedule summary: `Every {days} · {time} · {Weeks ...}`
- Toasts: `Created {n} task(s)`, `Updated {n} task(s)`, `Removed {n} task(s)` / combined `Created n tasks, updated m tasks`

---

## Settings

**`src/app/settings/page.tsx`**
- Title: `Settings`
- Subtitle: `Semester, sync, notifications, customisation and backup.`

**`src/components/settings/SetupWizard.tsx`**
- Title: `Set up Semesterly`
- Description: `Three quick steps, you can still make changes later in Settings.`
- Steps: `Semester`, `NUSMods`, `Canvas`
- Progress: `Step {n} of {m}`
- Close button: `Close`
- Step 1 copy: `First, pick your school and the Monday where teaching week 1 starts. We've guessed your semester for today.`
- Step 2 copy: `Optional: import your timetable and weekly reminders from a NUSMods share link. You can also add modules manually later.`
- Step 3 copy: `Optional: connect Canvas to pull in assignments and events, then pick which ones become tasks. You can skip this and connect any time from Settings.`
- Buttons: `Continue`, `Back`, `Skip for now`, `Finish setup`
- Toasts: `Could not save semester` / `Please try again.`, `Could not finish setup` / `Please try again.`

**`src/components/settings/AccountSection.tsx`**
- Section title: `Account`
- Description: `How your data is stored and synced.`
- Local mode heading: `This browser only`
- Body: `Data is saved in this browser only. Add Firebase config to sync across your phone and laptop.`
- Notice: `Add the NEXT_PUBLIC_FIREBASE_* environment variables from README.md and restart the app to enable Google sign-in and cloud sync.`
- Signed in fallback: `Signed in`
- Button: `Sign out`
- Signed out copy: `Sign in to sync your semesters, modules, tasks and notes across devices.`
- Button: `Sign in with Google`
- Toasts:
  - `Sign in failed` / `Could not sign in with Google. Please try again.`
  - `Signed out`
  - `Sign out failed` / `Could not sign out. Please try again.`

**`src/components/settings/SemesterSection.tsx`**
- Section title: `Semester`
- Description: `Teaching weeks, recess, reading week and exams.`
- Empty heading: `No semester yet`
- Text: `Use the setup steps above, or create one manually.`
- Button: `New semester`
- Label: `Active semester`; hint: `Shown across Today, Tasks, Calendar and Automations.`
- Meta: `{school} · {n} teaching weeks`
- Sheet title: `New semester`
- Sheet description: `Set up the academic calendar for a new semester.`
- Buttons: `Cancel`, `Create semester`
- Toasts: `Semester created` (desc: name), `Could not create semester` / `Please try again.`, `Could not switch semester` / `Please try again.`

**`src/components/settings/SemesterEditor.tsx`**
- Labels: `School`, `Semester name`, `Week 1 starts (Monday)`, `NUSMods academic year`, `NUSMods semester`, `Teaching weeks`, `Recess after week`, `Exam weeks`, `Reading week`
- Hints: `Teaching week 1 begins on this Monday.` / `Teaching week 1 must begin on a Monday.`, `Used for NUSMods timetable import, e.g. 2026-2027.`
- Options: `No recess`, `After week {n}`; semesters `Semester 1`, `Semester 2`, `Special Term I`, `Special Term II`
- Reading week desc: `Add a study week after the last teaching week, before exams.`
- Preview label: `Timeline preview`
- Preview format: `Week 1 starts {date} · Recess {range} · Reading week {range} · Exams {range}`
- Warning: `Set a valid Monday start date to preview the semester timeline.`
- Buttons: `Snap to Monday`, `Save changes`
- Errors:
  - `Give this semester a name.`
  - `Pick the Monday your first teaching week starts.`
  - `Enter a valid date.`
  - `Week 1 must start on a Monday.`
  - `Use 1–30 weeks.`
  - `Pick a week before the last teaching week.`
  - `Use 0–12 weeks.`
  - `Use the form 2026-2027.`
  - `Pick a semester.`
- Toasts: `Semester updated`, `Could not save semester` / `Please try again.`

**`src/components/settings/NusmodsSection.tsx`**
- Section title: `NUSMods timetable`
- Description: `Import your classes and weekly reminders from a NUSMods share link.`
- Label: `NUSMods share link`
- Hint: `In NUSMods open your timetable, click Share/Sync and copy the share link.`
- Placeholder: `https://nusmods.com/timetable/sem-2/share?...`
- Button: `Import`
- No semester notice: `Create a semester first, then paste your NUSMods share link here.`
- Errors:
  - `Paste your NUSMods timetable share link first.`
  - `That doesn't look like a NUSMods timetable share link. Open NUSMods → Timetable → Share/Sync and copy the link.`
  - `No modules were found in that share link.`
  - `NUSMods import returned an unexpected response.`
  - `Could not import from NUSMods. Please try again.`
- Preview errors heading: `Some modules could not be imported:`
- Empty: `No modules were found in that share link.`
- Preview label: `Preview · {n} module(s)`
- Badge: `{n} selected`
- Credits: `{n} MC`
- No lessons: `No matching classes found for the selected class numbers.`
- Checkbox: `Create weekly automations`
- Subtext: `Lecture → “watch recording” reminder · Tutorial → “prepare tutorial” reminder.`
- Footer note: `Existing modules are matched by code; their NUSMods classes are replaced.`
- Import button: `Import {n} module(s)`
- Toasts: `NUSMods import complete` (desc: `{n} new module(s) · {n} class slot(s) · {n} automation(s) · {n} task(s)`), `NUSMods import failed` / `Something went wrong while importing.`
- Server-style errors (via API): `{code}: invalid module code`, `{code}: network error`, `{code}: not found for {acadYear}`, `{code}: request failed (HTTP {status})`, `{code}: invalid response`, `Invalid academic year: {acadYear}`, `{code}: could not read module data`

**`src/components/settings/CanvasSection.tsx`**
- Section title: `Canvas`
- Description: `Sync assignments and events from Canvas LMS. New ones wait for your review.`
- Review row (when items are waiting): `{n} item(s) to review`, button `Review`
- Labels: `Canvas base URL`, `Personal access token`
- Hints: `Usually https://canvas.nus.edu.sg.`
- Placeholder: `Paste your access token`
- Show/hide aria: `Show token`, `Hide token`
- Helper: `Canvas → Account → Settings → + New Access Token. The token is stored in your account and only sent to this app's server to talk to Canvas.`
- Checkbox: `Include calendar events`
- Subtext: `Also import Canvas events, not just assignments.`
- Buttons: `Verify`, `Sync now`, `Disconnect`
- Validation/errors:
  - `Enter your Canvas base URL and personal access token.`
  - `Verification failed ({status}).`
  - `Could not verify Canvas. Check the URL and token.`
  - `Add and verify a Canvas access token first.`
  - `Create a semester before syncing Canvas.`
- Notices:
  - `Verified as {name}. Canvas is ready to sync.`
  - `Synced: {n} to review, {n} updated.`
- Stats labels: `Last synced`, `Last sync`, `Canvas tasks`; values `Never`, `—`, `{review} to review · {updated} updated`, `{n} in this semester`
- Course mapping heading: `Course mapping`
- Description: `Courses are auto-matched to modules by code. Ignore a course to skip its assignments and events. Changes apply on the next sync.`
- Empty: `Run a sync to see your Canvas courses and map them to modules.`
- Table labels: `Canvas course`, `Module`; options `Not linked`, `Ignore course`
- Course meta: `{courseCode} · Course {id}`
- Toasts:
  - `Canvas connected` (desc: `Verified as {name}.` / `Token verified.`)
  - `Could not save Canvas settings` / `Please try again.`
  - `Canvas synced` (desc: `{review} to review · {updated} updated`)
  - `Could not update Canvas options` / `Please try again.`
  - `Could not update course mapping` / `Please try again.`
  - `Canvas disconnected` (desc: `Your access token was removed.`)
  - `Could not disconnect Canvas` / `Please try again.`
- Canvas-client errors (user-visible via notices):
  - `Canvas base URL is required`
  - `Canvas base URL is not a valid URL`
  - `Canvas base URL must use https`
  - `Canvas base URL must not contain credentials`
  - `Canvas base URL has an invalid host`
  - `Could not reach Canvas`
  - `Canvas rejected the access token`
  - `Canvas denied access to this resource`
  - `Canvas resource was not found`
  - `Canvas request failed with status {n}`
  - `Canvas returned an invalid response`
  - `Canvas returned an unexpected response`

**`src/components/settings/CustomisationSection.tsx`**
- Section title: `Customisation`
- Description: `Theme, calendar, and notes.`
- Label: `Theme`; hint: `Applies to this device. System follows your device appearance.`
- Options: `System`, `Light`, `Dark`
- Toggle heading: `Show weekends`; desc: `Include Saturday and Sunday in the week view.`
- Label: `Note editing`; hint: `Live preview styles your notes as you type. Plain Markdown shows the text with all its symbols.`
- Options: `Live preview`, `Plain Markdown`
- Label: `Note heading font`; hint: `Used for note titles and Markdown headings.`; options: `Mono`, `Sans`
- Toasts:
  - `Could not save preference` / `Please try again.`

**`src/components/settings/NotificationsSection.tsx`**
- Section title: `Notifications`
- Description: `Deadline reminders and push notifications.`
- Label: `Notify me before deadlines`
- Hint: `Get reminders on devices with push notifications turned on, or in this browser while Semesterly is open. Choose Off to disable.`
- Notify options: `Off`, `15 minutes before`, `1 hour before`, `3 hours before`, `1 day before`, `{n} minutes before`
- Sub-block heading: `Push notifications`
- Status lines:
  - `Checking this device…`
  - `This browser doesn't support push notifications. Reminders still work while Semesterly is open.`
  - `Add Semesterly to your Home Screen to get reminders on iPhone: tap Share, then Add to Home Screen, then open it from the icon.`
  - `Sign in to get reminders on this device.`
  - `Push notifications aren't available yet.`
  - `Notifications are blocked. Allow them in your browser settings to turn push reminders back on.`
  - `Get deadline reminders on this device even when Semesterly is closed.`
  - `Deadline reminders are on for this device.`
- Status badges: `Off`, `On`, `Blocked`, `Not set up`, `Sign in`, `Home Screen`, `Unavailable`, `Checking`
- Push buttons: `Turn on for this device`, `Send test notification`, `Turn off for this device`
- Sub-block heading: `Browser notifications`
- Desc: `Reminders show while Semesterly is open in this browser.`
- Badges: `Allowed`, `Blocked`, `Not asked`, `Unsupported`
- Button: `Enable notifications`
- Status lines:
  - `Browser notifications are on.`
  - `Notifications are blocked for this site. Allow them in your browser settings to turn reminders back on.`
  - `This browser does not support notifications.`
- Toasts:
  - `Could not save reminder setting` / `Please try again.`
  - `Notifications enabled` / `You'll get reminders while Semesterly is open.`
  - `Notifications blocked` / `You can allow them again in your browser site settings.`
  - `Could not request notification permission` / `Your browser didn't show the permission prompt. Please try again.`
  - `Push notifications on` / `This device will get deadline reminders even when Semesterly is closed.`
  - `Could not turn on push notifications` / error message or `Please try again.`
  - `Push notifications off` / `This device won't get deadline reminders while Semesterly is closed.`
  - `Could not turn off push notifications` / error message or `Please try again.`
  - `Could not send test notification` / `Sign in again and retry.` or `Please try again.`
  - `Push notifications aren't available yet.` (description: server error)
  - `This device isn't connected for push notifications` / `Turn push notifications off, then on again.` or server error
  - `Test notification sent` / `Delivered to {n} device(s).` / `Delivered to {n} device(s); {m} failed.`
  - `No test notification sent` / `Turn on push notifications for this device first.` / `There was an error with enabling push notifications. Turn it off, then on again.` / `The notification couldn't be delivered. Please try again.`

**`src/components/settings/DataSection.tsx`**
- Section title: `Data`
- Description: `Backup, restore and reset your Semesterly data.`
- Export heading: `Export backup`
- Desc: `Download all semesters, modules, tasks, automations, timetable slots, notes and settings as a JSON file.`
- Button: `Export backup`
- Import heading: `Import backup`
- Desc: `Replace everything with a backup file exported from Semesterly.`
- Button: `Import backup`
- Delete heading: `Delete semester`
- Desc: `Permanently remove “{semester.name}” and its modules, tasks, automations, timetable and notes.` / `There is no semester to delete.`
- Button: `Delete semester`
- Import sheet: `Import backup?`
- Description: `This replaces all current data with “{file}”. This cannot be undone.`
- Body: `Your current semesters, modules, tasks, automations, timetable slots, notes and settings will be overwritten.`
- Buttons: `Cancel`, `Replace data`
- Delete sheet: `Delete semester?`
- Description: `This permanently deletes “{semester.name}” and everything in it.`
- Warning: `Deleting a semester also removes its modules, tasks, automations, timetable slots and {n} note(s).` When a notepad has content, it ends `, as well as its notepad content.`
- Toasts:
  - `Backup exported` / `Check your downloads folder.`
  - `Could not export backup` / `Please try again.`
  - `Could not read file` / `Choose a JSON backup exported from Semesterly.`
  - `Backup imported` / `Your data has been restored.`
  - `Could not import that backup.`
  - `Semester deleted` (desc: name)
  - `Could not delete semester` / `Please try again.`

---

## System / Shared Labels

**`src/lib/colors.ts`**
- Task kinds: `Assignment`, `Quiz`, `Exam`, `Lecture`, `Tutorial`, `Lab`, `Reading`, `To-do`, `Event`
- Priorities: `Urgent`, `High`, `Normal`, `Low`

**`src/lib/academic.ts`**
- Week labels: `Week {n}`, `Recess Week`, `Reading Week`, `Exam Week {n}`, `Before semester`, `Semester ended`
- Guessed semester names: `AY{yy}/{yy+1} Sem 1`, `AY{yy}/{yy+1} Sem 2`

**`src/lib/dates.ts`**
- Due labels: `Today {HH:mm}`, `Tomorrow {HH:mm}`, `{Weekday} {HH:mm}`, `{d MMM} {HH:mm}`, `Yesterday`, `{n}d overdue`
- Notification due labels: `Due today at {HH:mm}`, `Due tomorrow at {HH:mm}`, `Due {Weekday} at {HH:mm}`, `Due {d MMM} at {HH:mm}`, `Due yesterday`, `Due {n}d overdue`

**`src/components/tasks/TaskRow.tsx` / `ui`**
- `Mark as done` / `Mark as not done`
- Menu default aria: `Open menu`
- Toast dismiss aria: `Dismiss notification`
- Sheet close aria: `Close`
- Dialog default aria: `Dialog`

**`src/lib/calendarItems.ts`**
- Week codes: `W{n}`, `R`, `RW`, `E{n}`

**`src/components/calendar/ScheduleView.tsx`**
- Month/week/agenda labels as above.

---

## Remaining notes / deliberately kept copy

- Kept original per review: `Push notifications` and `Browser notifications` headings; unsupported-browser push message; iPhone Home Screen instructions; all six automation template descriptions.
- Browser-notifications blocked message still reads `Notifications are blocked for this site. Allow them in your browser settings to turn reminders back on.` (separate from the push status wording).
