# Career Navigator — Career Portfolio and grade-by-grade path

Built December 23, 2026 after the workforce consultant's recommendation (Peter): a visual, game-like
experience students return to from Grade 7 through high school, with progress tracking, a growing
career portfolio and counsellor engagement.

## What students get

- **Grade-by-grade career path** (dashboard and My Courses): Grades 7–12 as stages: Discover, Explore,
  Prepare, Build foundations, Plan, Transition, and then "Your career". Each grade has five goals.
  - Some goals tick themselves from the student's plan; the student ticks the rest.
  - Completing a grade's goals reaches its milestone.
  - Each grade has a "Getting ready for Grade N" note.
  - The path has no points, rankings, streaks or comparisons, and earlier grades are never shown as missed.
- **My Career Portfolio** (top of My Career Plan): a single record that includes:
  - career aspirations (main goal, chosen and saved careers);
  - interests and strengths;
  - achievements (milestones, goals ticked, courses taken or planned, activities, reviews);
  - careers asked about with ACIA™ (visible only to the student);
  - teacher and counsellor feedback;
  - **How your plans have grown**: one snapshot per school year, marking careers that are new that year.
  - Students can print or save it as a PDF.

## Privacy decisions (owner, 2026-12-23)

- Snapshots are kept **until the student removes a past year or deletes their account**.
  - The current year's snapshot updates with the plan.
  - Past years can be removed by the student.
- Counsellors and teachers see the portfolio **only through the student's existing view-only sharing**.
  Revoking sharing removes their access immediately.

## Safeguards

- Snapshots are built only from the course plan and saved career IDs. They contain no ACIA™ questions
  or interests and no free text.
- The new table `navigator_portfolio_snapshots` is protected by the same delete guard as other
  Career Navigator tables. Removing a year, or erasing the account, empties the row's data.
- Account deletion and privacy-request deletion both empty every snapshot (`eraseNavigatorAccount`).
- Snapshots follow the same Premium and "saving plans" consent rules as the course plan.
- A student removing a snapshot is recorded in the audit log.
- Tests: 19/19 portfolio checks run on synthetic data (school-year boundary, premium gate, ownership,
  sharing and revoke, deletion), and the admin privacy checks still pass (62/62).

## Privacy policy wording (approved by the owner 2026-12-23, added to career-navigator-privacy.html)

**Section 2, information we collect**, after "Saved careers and career plans.":

> Career portfolio snapshots — one summary per school year of the careers, interests, strengths and
> milestones in your plan, so you can see how your plans grow from year to year.

**Section 8, Student-Controlled Sharing**, new line:

> When you share your career plan, the people you share with can also view your career portfolio,
> including your yearly snapshots. The careers you ask ACIA™ about are never shared.

**Section 9, Account Deletion and Data Retention**, new line:

> Career portfolio snapshots are kept until you remove them or delete your account. You can remove a
> past year's snapshot at any time from My Career Plan.

## Not built yet (next steps)

- **Scenario missions**: built 2026-12-23 as "Career missions" (the three Career Discovery stories). More stories need content checked by a subject expert.
- The educator class view could show milestone progress across students. This would be aggregate data
  and would follow the existing suppression rules.
