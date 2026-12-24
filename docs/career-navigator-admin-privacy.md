# Career Navigator — Administrative Access and Student Privacy

Status: built and tested with synthetic data (2026-12-17). **Not deployed.** Production deployment needs the owner's authorization.

Career Navigator serves children and minors. Admins manage the platform from aggregated figures. They see one account at a time, and only to resolve a documented support or privacy request.

## 1. What was reviewed first

| Area | Finding | Action |
|---|---|---|
| Career Navigator admin page and routes | No user lists or exports. One support lookup (added earlier the same day) that had no reason field. | Lookup rebuilt (section 3). |
| `/admin/navigator-consent?user_id=` | Per-account consent history, available to any super admin with no reason recorded. | Now opens only while that account has an open privacy request. Audited. |
| `/admin/navigator-gateway/answers` | Cached ACIA™ answers built from templates. Not linked to any student. | Owner only. |
| **Student sign-in `/navigator/auth/login`** | **Signed in admin accounts with a password alone and issued a 30-day token.** This bypassed two-step verification. | Now refuses every account except Career Navigator ones, with the same message as a wrong password. |
| `/navigator/account/verify-email` | Could issue a 30-day token for any role. | Career Navigator accounts only. |
| Hosting | **AACP Main (aviationaerospacecompetency.com) and Career Navigator run on the same AWS server and database.** One super admin account serves both admin dashboards. | Career Navigator admin access now needs explicit Career Navigator permissions (section 2). |
| AACP Main admin routes that take an account ID | Could act on a Career Navigator account if given its ID. | They now return "not found" for Career Navigator accounts. |
| AACP Main `/audit/logs` | Showed Career Navigator activity. | Career Navigator actions and accounts are now excluded. |

## 2. Access control (least privilege)

**Who can reach the admin area**
- Every `/admin/navigator*` route goes through one gate, `navigatorAdminGate`.
- The gate requires all of the following:
  - The AWS Canada backend. Everywhere else returns 404, so the old Cloudflare database can't be searched.
  - An admin or super admin role.
  - A token from a sign-in completed with two-step verification (`mfa` claim) that is at most 12 hours old.
  - A 15-minute access token.
  - The specific permission for that area.

**Permissions** (table `navigator_admin_permissions`)

| Permission | Covers |
|---|---|
| `dashboard` | Overview, access codes, notifications |
| `support_lookup` | Account Support Lookup |
| `privacy_requests` | Privacy requests and the consent-history view |
| `owner` | Everything above, plus access management, monitoring and the audit log |

**How permissions are granted and reviewed**
- Permissions go only to active admin accounts that have two-step verification on.
- Each permission lapses after 90 days unless an owner confirms "Still needed", which is the periodic review.
- Removing a permission takes effect immediately.
- **Bootstrap:** until an owner is named, a super admin acts as owner. The page shows a notice recommending a dedicated Career Navigator admin account. This is still the shared AACP Main super admin, so naming a dedicated owner is the step that completes the separation.

**Sessions**
- The admin page keeps the token for the browser tab only (sessionStorage), not across restarts.
- It signs out after 15 minutes without activity and clears the screen on sign-out.

**No impersonation:** there is no route that lets an admin act as a student.

## 3. Account Support Lookup

**How a lookup works**
- It searches by exact email or exact AACP™ Student ID only. Partial matches, wildcards, autocomplete and multiple results are not possible.
- It requires a reason, chosen from: account activation, subscription, codes, email verification, parental approval, sign-in, privacy inquiry, or deletion request.
- It also requires a ticket reference, or a note of at least 10 characters. Emails and phone numbers typed into the note are removed before it is stored.

**What it shows**
- Student ID, the email in masked form, account type and status, and the creation date.
- Whether the email is verified and whether two-step verification is on.
- Plan, plan end date, and whether the plan is paid.
- Privacy Policy and Terms of Use acceptance, each with its version.
- Whether the required consents are complete, and the parental approval status.

**What it never shows**
- Career interests, strengths, saved pathways, course plans, recommendations or ACIA™ activity.
- AI conversations, browsing, sharing relationships or payment details.
- Credentials, parent contact details, the full email or internal account IDs.

**Boundaries and limits**
- AACP Main accounts and admin accounts come back as "not found".
- A lookup never creates or changes anything; it doesn't even issue a Student ID.
- Each admin is limited to 60 lookups an hour and 200 a day.
- After 10 searches in an hour that find no account, that admin's lookups pause for the hour. The pause is recorded and flagged, to prevent guessing.

## 3a. Educator account confirmation (added 2026-12-23/24)

Anyone could choose "teacher" or "career advisor" at sign-up, so educator tools stay locked until the account is confirmed. Until then the account has the student view, and the server refuses shared-plan access, plan reviews, invite codes and the Career Advisor plan.

**How accounts are confirmed**
- Automatically, for a verified email on an approved school or school-board domain. The owner keeps this list in the admin page. Personal email providers can't be added, and only staff domains should be.
- Otherwise by an admin with the Account Support Lookup permission, through either:
  - Account Support Lookup with the reason "Account activation"; or
  - the list below.
- Every decision needs a ticket reference or a note on how the person was checked, and is recorded in the signed audit.

**Owner-approved exception to "no user lists" (2026-12-24): "Educator accounts to confirm"**
- Shows teacher and career advisor accounts that aren't confirmed yet. Student accounts never appear.
- Shows the Account ID, masked email, account type, created date and confirmation status. No plans, activity, students or full emails.
- Needs the Account Support Lookup permission. Each time the list is opened it is recorded in the audit (`educator_queue_view`, with the count).
- No export. At most 200 rows. The list is cleared on sign-out.

**School or work email required (2026-12-24):** new teacher and career advisor accounts can't use a personal email provider (Gmail, Outlook, Yahoo, internet providers, and others). Those people can sign up as students.

**Case-by-case exception (2026-12-24):** for a real educator who only has a personal email, an admin opens their account in Account Support Lookup (reason "Account activation"), checks the person, and chooses "Make teacher" or "Make career advisor". The account is switched and confirmed in one step, with a ticket or note, and recorded in the signed audit as `educator_exception`. Only accounts whose owner said they are 18 or older can be changed, so a student's account can never become an educator account. Refusals are audited too.

**Existing accounts:** educator accounts created before 2026-12-23 keep working and appear in the list as "Created before checks began" until they are confirmed or declined.

## 4. Privacy requests

- Supported request types: access, correction, consent withdrawal and deletion. Self-service deletion in Career Navigator is unchanged.
- **Workflow:**
  1. Open the request by exact match. It gets a reference such as `PR-20261217-3F2A`.
  2. Record how the requester's identity and authority were verified: a reply from the registered email, a request made while signed in, the parent/guardian on file, or other documented verification.
  3. Complete or close the request. Nothing can be completed before step 2.
- **Deletion** runs exactly the same erasure as self-service deletion (shared `eraseNavigatorAccount`). It cancels any subscription first, and the admin must type the request reference to confirm.
- **Consent withdrawal** records the withdrawal of ACIA™ AI guidance and/or email summaries in the consent store (source `privacy_request`), and turns email delivery off.
- **Access and correction** are handled outside the system and recorded with a short outcome note that contains no personal details.

## 5. Audit and accountability

- The table `navigator_admin_audit` records:
  - admin ID, time, action and documented purpose;
  - ticket reference, outcome and account ID (where there is one);
  - details.
- What is recorded:
  - every lookup, including those that find nothing;
  - every paused lookup;
  - every privacy-request step;
  - every permission change and every view of the consent history;
  - every admin change (codes, announcements, notification settings).
- A lookup is written to the log **before** any result is returned. The typed email is never stored.
- Each row is signed with HMAC. The owner's monitoring panel checks the most recent 1,000 rows and reports any that were altered.
- The owner's audit view shows accounts as short references (`acct-1a2b3c4d`), not names or emails.
- No route can edit or delete the admin audit log.

## 6. Monitoring

The owner panel shows, for each admin over the last 7 days:
- lookups in the last 24 hours and the last 7 days;
- searches that found no account;
- lookups outside 7 am–8 pm Calgary time;
- privacy-request steps.

It raises signals for:
- more than 30 lookups in 24 hours;
- more than half of lookups finding no account;
- paused lookups;
- 3 or more lookups out of hours.

## 7. Aggregated dashboard

**Figures shown**
- Accounts in total, new in the last 30 days, and email-verified.
- Accounts by type.
- Subscriptions by plan, paid active subscriptions, and paid cancellations in the last 30 days.
- Access-code use.
- Notification delivery.
- Active plan shares with educators, and pathway reviews by status.
- Career-interest trends: the top careers by number of interested students.

**Privacy safeguards**
- Student-population counts from 1 to 9 show as "<10".
- A career appears in the trends only when 10 or more students are interested in it.
- Notification failure reasons have email addresses removed.
- There is no drill-down from any figure to individual records.

## 8. Test results (synthetic data only)

`admin_privacy_test.mjs` runs through the real router, sign-in and token checks: **62/62 passed.** It covers:

- **Two-step and sessions:** the two-step requirement, old or long-lived tokens refused, and the AWS-only gate.
- **Sign-in boundaries:**
  - the student sign-in refuses admins and AACP Main accounts;
  - student sign-in still works.
- **Permissions:**
  - least privilege, including support-only admins;
  - grant rules (two-step verification required, no student accounts);
  - lapse, renewal and removal.
- **Lookup:**
  - reason and ticket rules, and exact match;
  - the permitted fields, and that nothing prohibited is returned;
  - AACP Main and admin accounts appear as "not found";
  - the under-13 parental approval status;
  - the guessing pause.
- **Audit:**
  - required fields are present and no email is stored;
  - signatures are valid, and an altered row is detected;
  - monitoring flags are raised.
- **Aggregates:** small-number suppression and the trend threshold.
- **Privacy requests:**
  - creating a request;
  - identity verification required first;
  - consent withdrawal;
  - deletion with typed confirmation;
  - the consent-history gate.
- **AACP Main boundary:**
  - main admin routes refuse Career Navigator accounts;
  - the main audit log excludes Career Navigator activity.
- **Self-service deletion** is unchanged.

Regression suites:
- Two-step sign-in (11/11), payments (25/25) and notifications (43/43) all pass.
- Access codes passed 25/26. The one failure is expected: the OSCA2026-TRY30 code really expired on Dec 16.

## 9. Outstanding privacy risks and decisions needed

1. **Shared admin account:** the AACP Main super admin is currently the Career Navigator owner by bootstrap. Create a dedicated Career Navigator admin account (with two-step verification) and grant it `owner`.
2. **Audit retention:** no approved schedule exists yet, so entries are kept indefinitely. An approved retention period is needed; the setting `NAVIGATOR_ADMIN_AUDIT_RETENTION_DAYS` is reserved for it.
3. **Database-level protection:** the audit log is tamper-evident (signed rows) but not tamper-proof. Anyone with direct database credentials could delete rows. Recommended: a separate database role with insert-only rights on the admin audit log, plus an AWS backup or export.
4. **Sign-up shows that an email is in use somewhere in AACP.** Both products share one account table, so Career Navigator sign-up says "an account with this email already exists" for AACP Main emails too. It doesn't reveal which product.
5. **Small-number suppression is per figure.** Subtracting one figure from another (for example, total minus the other types) could narrow a small group. Totals are still exact above 9.
6. **The AACP Main super admin can still read the shared database through AACP Main tools** that weren't part of this review (e.g. coach dashboards). Those already exclude Career Navigator roles, but they haven't been re-audited here.

## 10. Privacy documentation updates to consider (not changed — owner approval required)

- The Career Navigator Privacy Policy already lists "Respond to account support and privacy inquiries" as a purpose.
- Consider adding:
  - that support staff access is limited, logged and reviewed;
  - how privacy requests are verified, including the parent/guardian route for under-13s;
  - how long admin audit records are kept, once a retention period is approved.
