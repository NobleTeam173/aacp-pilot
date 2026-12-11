# Career Navigator — Career Journey Support & Notifications

Implementation summary, privacy safeguards and approvals needed before email is switched on.
Prepared 2026-12-11. **Status: built and tested; email summaries OFF.**

## 1. What was built

| Area | Delivered |
|---|---|
| Notification centre | Bell in the Career Navigator header for signed-in Student, Teacher and Career Advisor accounts. Shows an unread count, unread/read status, **Mark all as read**, **Take a look** (opens the right page), **Remind me in a week** (snooze), **Dismiss**, history, and a link to preferences. A dropdown on desktop, full width on phones. Styled in AACP crimson, with a small badge and no pop-ups. |
| Automated reminders | Worked out from data the account already keeps: saved careers, career goal, completed discovery stories and the course plan. **One reminder per incomplete activity, ever.** It is cancelled automatically when the activity is done, dismissed or deleted. No reminders come from inactivity alone. At most one automated reminder per 7 days. |
| Announcements | Admins publish verified new pathways, scholarships, deadlines and teacher/advisor resources. Students see career-specific news only when it matches careers they saved or discovered. |
| Sharing and review events | A teacher or counsellor is notified when a student shares a plan with them or asks for a review. The student is notified when the review is ready. These notifications only cover activity the student authorized. |
| Preferences | **My Career Plan → Notification preferences.** Each category can be switched on or off. Delivery: In Career Navigator only (default), Monthly email summary, Weekly email summary, or Turn off all non-essential notifications. |
| Email summaries | Opt-in only. They carry category counts and a sign-in link: no answers, results or competency profiles, and no tracking. There is a one-click unsubscribe link. Sent only through Amazon SES in Canada (no fallback provider). **Disabled by a server switch.** |
| Administration | A Notifications card in `navigator-admin.html` covers: aggregate statistics, publishing and withdrawing announcements, reminder timing, quiet hours, email delivery status, failed deliveries with retry, and a dry-run preview of the next summary run. There are no per-student views and no engagement rankings. |

### Reminder timing (owner's frequency table, adjustable in admin)

| Notification | Rule |
|---|---|
| Incomplete career discovery | One reminder 7 days after sign-up if no discovery story has been finished |
| Incomplete career or educational plan | One reminder each, 14 days after sign-up: no career goal yet, no planned courses, profile ("About you") not filled in, saved career not explored further. Course and profile reminders only go to Premium accounts, since My Courses is Premium. |
| New career pathways | In the bell when published; in the email summary (monthly by default) |
| Relevant scholarships | In the bell when published (only when relevant to the student's careers); in the email summary |
| Application deadlines | 30 and 7 days before, **only if the student turns it on** (off by default) |
| Career journey review | Optional, once every 3 months (off by default) |
| Teacher and Career Advisor resources | In the bell when published; in the email summary |
| General inactivity | **Never** |
| Account and security alerts | Unchanged: these are separate from this system and always sent as needed |

## 2. Infrastructure changes

All of these are additive. No existing feature changed, and nothing new is collected.

- **Database** (Career Navigator database on AWS RDS, ca-central-1). New tables, created automatically on first use:
  - `navigator_notifications`
  - `navigator_notification_prefs`
  - `navigator_announcements`
  - `navigator_notification_deliveries`
  - `navigator_notification_settings`
- **Consent store** (AWS Canada): a new optional consent type, `notification_email` (version `2026-12-11`). Each record holds the status, timestamp, method (`self_web` or `email_unsubscribe`) and policy version.
- **API** (`worker.js`):
  - `GET /navigator/notifications`
  - `POST /navigator/notifications/{read|dismiss|snooze}`
  - `GET|PUT /navigator/notifications/preferences`
  - `POST /navigator/notifications/unsubscribe` (signed token, no sign-in needed)
  - `/admin/navigator/notifications/*` (admin and super_admin only)
- **Scheduler** (`server.js`): an hourly summary check that **only runs when `NAVIGATOR_NOTIFY_EMAIL=on`**. Each run rechecks consent, age, preferences, quiet hours and whether the activity is still unfinished before sending. Each user is claimed once per run, so no duplicates are sent.
- **Account deletion**: notification text is erased, delivery is set to off, and email consent is withdrawn along with the rest of the account. Records are erased with UPDATE rather than DELETE, which respects the Career Navigator delete guard.

## 3. Privacy safeguards

- **Data minimization:** reminders reuse existing saved data. There is no new behavioural tracking, no profiling for marketing or retention, no streaks and no countdowns.
- **Data residency:** notifications, preferences, schedules, history and consent records stay in AWS Canada. Email goes only through SES ca-central-1; the Resend fallback used by other emails is **not** used for summaries.
- **Email content:** a count of updates by topic and a sign-in link. No names, results, answers or competency profiles. No images or tracking pixels.
- **Sender identification (CASL):** summary emails have their own footer. It names AACP™, gives the mailing address and a contact email, and includes the unsubscribe and preference links. It doesn't use the "transactional email" wording.
- **Time zone:** used only for email quiet hours. It is stored only while email summaries are on, and cleared when they're turned off or the user unsubscribes.
- **Retention:** notifications are erased after 12 months: the text is blanked and the record marked erased. Delivery records are detached from the account after 12 months. This runs automatically once a day.
- **Read, dismissed and snoozed status:** kept only so the bell works, and erased with the notification after 12 months or when the account is deleted.
- **Minors:**
  - Under-13 accounts can use in-app notifications, which are covered by the guardian's existing platform-use authorization. Email summaries are **not available** to under-13s, because the Parental or Guardian Authorization Form doesn't cover them.
  - 13–17-year-olds give their own consent, in line with the existing consent model.
- **Educators:** they never see a student's activity, results or inactivity. They only receive notifications about plans a student chose to share with them.
- **Admin reporting:** aggregate counts only. No user IDs or emails appear in reports.
- **AACP Main separation:** only Career Navigator accounts receive these notifications. AACP Main accounts are excluded.

## 4. Test results

**43 automated server checks passed.** They ran against a local test database using the real `worker.js` code. They confirmed that:

- new accounts receive nothing, and inactivity alone triggers nothing;
- one reminder is created per activity, with no duplicates on re-check;
- finishing an activity cancels its reminder;
- a dismissed reminder never returns, and a snoozed one returns once its snooze ends;
- the weekly limit holds, and mark-all-read works;
- deadline and quarterly reminders are off by default;
- switching a category off cancels its pending items;
- email is refused while the server switch is off, needs explicit confirmation, and records consent with version, method and timestamp;
- under-13 accounts cannot turn email on;
- the summary email contains counts only, has no images, and includes preference and unsubscribe links;
- a second run sends nothing, unsubscribe withdraws consent, a forged unsubscribe token is rejected, and opted-out users get no email;
- announcement role targeting and career matching work, withdrawing an announcement removes it, and a scholarship or deadline without a verified source is refused;
- non-admins are blocked from admin routes, and admin reports contain no user details;
- account deletion erases notification records; the 12-month retention erases old records and leaves recent ones; time zone is stored only with email; the summary footer identifies the sender and address;
- AACP Main accounts receive nothing.

**Browser check:** the bell, badge, panel, dismiss, "Take a look" navigation, preferences and the email confirmation step were tested on desktop and at phone width, with no sideways scrolling. The API was simulated locally because the server change is not yet deployed.

**Not yet tested:** the system against the production Postgres database. That happens on deployment, with email still off.

## 5. Approvals needed before email is switched on

1. **Privacy Policy and Student Data Collection & Privacy Disclosure:** approve the section below, then publish a new revision. The site's legal documents were **not** changed. After approval, raise `CONSENT_POLICIES.privacy_policy.version` (and `notification_email` if its wording changes).
2. **Regulatory review:** Alberta PIPA, PIPEDA, Alberta POPA, CASL (consent records, sender identification and unsubscribe are built in) and any school board agreements.
3. **Parental or Guardian Authorization Form:** decide whether a future revision should let parents allow email summaries for under-13s. Until then they stay unavailable.
4. **SES production access:** AWS case 179590445500550 still needs the owner's reply. Until then SES can only send to verified addresses.
5. **Mailing address:** confirm the full mailing address for the email footer. It currently reads "Calgary, Alberta, Canada", matching the Privacy Policy. CASL requires a valid mailing address, and a PO box is acceptable.
6. **Switch on:** set `NAVIGATOR_NOTIFY_EMAIL=on` in the ECS task definition. Until then the platform sends no notification emails at all.
7. **Saved institutions:** Career Navigator doesn't yet let students save institutions. Deadline reminders are therefore tied to the student's saved careers, and an admin must enter each deadline with its official source.

## 6. Proposed privacy policy section (for approval — not published)

> **Service Notifications and Educational Reminders**
>
> The AACP™ Career Navigator may use existing account information, saved career interests, educational plans and activity completion status to provide relevant service notifications, educational reminders and career planning updates. These communications are intended to support users in managing their career exploration and educational planning activities.
>
> Notification preferences, notification history (including whether an update was read or dismissed) and, for email summaries only, your time zone are kept for up to 12 months and erased when you delete your account. Notifications appear inside Career Navigator. Email summaries are optional, are off unless you choose them, contain only a summary of new updates and a link to sign in, and are sent from Canada. We record when you agree to or withdraw from email summaries, and which version of this policy applied.
>
> Users may manage their notification preferences, and opt out of non-essential communications, at any time in My Career Plan → Notification preferences or from the unsubscribe link in any summary email.
>
> Educational activity data will not be used for targeted advertising, sold to third parties or disclosed to unauthorized individuals or organizations. Teachers and career advisors are not told about a student's activity, results or inactivity unless the student has chosen to share their plan with them.
>
> For users who are minors, notification services are subject to applicable consent requirements, parental or guardian authorization where required, and relevant institutional privacy agreements. Email summaries are not available to users under 13.
>
> Essential account, security and necessary service-related communications may continue where required to administer the platform.
