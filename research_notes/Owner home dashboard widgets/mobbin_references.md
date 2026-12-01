# Owner and employee home dashboard widgets: shipped-app references (Mobbin + vendor docs)

Scope: real shipped screens for owner/manager and employee home dashboards in workforce, HR, payroll, finance and operations apps, collected for NEVORA (small-business workforce app: scheduling, open shifts, time clock, timecards, time off, payroll prep; no sales data). Research date: 2026-12-01.

How this was gathered, and its limits:
- Mobbin MCP tools were available but rate-limited. About 30 calls returned HTTP 429 "Too Many Requests"; 9 screen searches returned results. Searches that never returned: "Rippling home dashboard", "Ramp home dashboard", "When I Work schedule app dashboard", "Jobber home screen", "dashboard needs attention list with counts and review actions", and the flow search "approving timesheets". Mobbin has no results here for Homebase, When I Work, Connecteam, Square Team, Rippling or Ramp. For those, the notes fall back to vendor help pages, cited inline.
- Every Mobbin URL below is copied exactly as the tool returned it. Descriptions come from the low-res previews the tool returned. Small text may be slightly off, so open the URL before quoting exact copy.
- Most Mobbin captures come from sandbox or trial accounts, so many figures read $0, 0 or "—". The layout and widget anatomy are reliable references. The numbers are not.
- "Why it reads premium" is my design assessment of the preview. Mobbin does not supply it.

## Q1. Catalogue of shipped references (what each widget shows)

### Takeaway
I found 50 Mobbin references (entries 1–44 and 53–58) plus 8 vendor-documentation fallbacks (entries 45–52) across workforce, HR, payroll, fintech and operations apps. The strongest owner homes (Deel, Gusto, Mercury, Shopify, Oyster, Deputy, When I Work) lead with action counts and money or time figures with a comparison, not decorative charts. The strongest employee homes (Gusto Mobile, Jobber, Remote, Upwork, DoorDash Dasher, Square Team) lead with next payday or pay period, the current or next shift, and week-to-date hours or earnings.

### Cited Findings

#### A. Workforce and field-service apps (closest analogues)

1. **Jobber (iOS) — worker Home** — [Mobbin](https://mobbin.com/screens/c3fc8f9e-52c4-465b-a55c-b7ac5eeec9a8?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
   - Widgets:
     - A small date line ("Wednesday, December 3rd") above a large greeting ("Good afternoon, Alex").
     - A map with a pin labelled with the next visit time ("6:00 PM").
     - A summary line: "1 visit worth Rp0" plus "0 visits complete", with a "View all >" pill.
     - A horizontally scrollable card for the current or next visit. It has a green left status bar, the client name, the time range "18:00 - 20:00", the address, "Visit for Alex Smith" and an assignee initials chip.
     - A "This week Nov 30 - Dec 6" section with a "View time..." link.
     - A floating + button. Tab bar: Home / Schedule / Timesheet / Search / More.
   - Comparison: done vs scheduled ("0 visits complete" against 1 visit).
   - Chart: none (map only).
   - Why premium: one large greeting with a small date line; a single accent colour (green) used only for status; a count plus value sentence instead of a chart.
2. **Deputy (web) — Me / Dashboard** — [Mobbin](https://mobbin.com/screens/a492a27e-bb67-4d8d-b5c2-fa206dbbde13?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
   - Widgets:
     - A left profile panel ("Alex Smith", "No scheduled shifts") with a green "Start unscheduled shift" button.
     - A "Dashboard" with three equal columns: **Needs Attention** (empty: "Enjoy your Day! There is nothing that needs your immediate attention."), **Needs Approval** (empty: "Great Job! You are all clear, nothing else to approve today.") and **What's happening?** ("Dream Team… Your team is just awesome.").
   - Chart: none.
   - Why premium: the three-bucket triage (attention / approval / activity) is very clear. The playful empty-state illustrations are less corporate.
3. **7shifts (web) — Pay Periods** — [Mobbin](https://mobbin.com/screens/d956209b-2bdd-4378-a108-7c4376ad0a69?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
   - Widgets:
     - Subtitle "Next upcoming pay period: April 14, 2025 - April 20, 2025".
     - A row "April 7, 2025 - April 13, 2025" with an "Upcoming" pill and a "Review" button.
     - A History row "April 1 - April 5, 2025" with a teal "Ready for review" pill, the muted text "0/2 location timesheets closed" and "Review".
   - Comparison: closed vs total (0/2).
   - Chart: none.
   - Why premium: a date range, a status pill and a single action per row, with lots of whitespace.
4. **Jobber (web) — Timesheets > Confirm payroll** — [Mobbin](https://mobbin.com/screens/23eb7cab-7b67-4aa7-b205-19b19d7eef8c?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
   - Widgets: a "Team" table with columns Name / Expenses / Hours / Status. The example row reads Sam Lee, $15.00, 8:00, "Awaiting payment" in orange with a warning icon. Sub-nav: Timesheets / Approve Timesheets / Confirm Payroll.
   - Chart: none.
   - Why premium: a quiet table where only the status cell carries colour.
5. **Grab Driver (iOS) — Booking Planner (open shifts to claim)** — [Mobbin](https://mobbin.com/screens/a2a5d8de-302d-47a0-9c99-ec6ccbc0ac54?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
   - Widgets:
     - A 7-day strip ("Today 15 … Wed 21") with the selected day in a filled green circle.
     - A list of claimable shifts, each with the "Shift" label, a bold time range ("12:00 AM - 03:00 AM"), a zone ("SG GC - North Shift") with a green dot, and a right-aligned pay ("S$0.00").
     - Tabs: Browse / My Bookings.
   - Chart: none.
   - Why premium: a strict two-line rhythm per row; pay right-aligned in a muted tone.
6. **DoorDash Dasher (iOS) — Schedule (empty state)** — [Mobbin](https://mobbin.com/screens/7f924d2b-98f4-499a-9e9f-45a8021912f8?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
   - Widgets: a day strip with today in a red circle, an "Available / Scheduled" segmented control, and "No Dashes scheduled" above an hourly grid (12 AM to 9 AM).
   - Chart: none.
   - Relevance: an employee "nothing scheduled" state that still shows the frame.

#### B. HR and payroll platforms (owner/admin home)

7. **Gusto (web) — Home** — [Mobbin](https://mobbin.com/screens/1a6001a9-476b-4011-8e29-c2b84efbf2fb?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
   - Widgets:
     - "Good morning" plus "Here's what's going on with your team at…".
     - A **Tasks** list with a "Priority" sort dropdown. Each task card has a teal left border, a bold title ("Choose S corporation status"), one explanatory line, a "Start >" link and a dismiss ×.
     - A right rail with "Payments in progress" (empty copy: "When you start paying your team, you'll see payments in progress here."), **Upcoming** ("Payroll — Bank Holiday — Thu Jan 1") with "Sync calendar", and Recommendations.
   - Chart: none.
   - Why premium: a two-column layout with a task-first main column and an upcoming-dates rail; one teal accent; generous line height.
8. **Deel (web) — Home: Payments tracker + For you today** — [Mobbin](https://mobbin.com/screens/d784bbd9-d9ff-4f4b-be16-20eca82fb631?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
   - Widgets:
     - "Hey, Alex" with a scoped search ("All / People / Finance").
     - A **Payments tracker** with two KPI tiles: "Payments due **$1.5M**, USD · 238 invoices" (selected, with a red alert icon) and "Awaiting funds $0, USD · 0 payments".
     - Under "Pending invoices details": a red callout "Action required: overdue invoices", a row "11 invoices overdue, Overdue for: 32 days" with a black "Pay now" button, and a row "227 invoices due, Due date: Dec 9th 2025" with "Review all".
     - A **For you today** list ("To-dos that require your attention"), each row an icon with a count badge: Data updates 8, Expense approvals 71, Contractors' submissions 38, Time tracking submissions 9, Candidates 21, Tasks 38.
   - Chart: none.
   - Why premium: a big money figure with a small count subline; red kept to one overdue callout; count badges instead of charts.
9. **Deel (web) — Home: Cycles tracker** — [Mobbin](https://mobbin.com/screens/d2510c24-f126-4a98-abd6-15786833f009?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
   - Widgets:
     - A "Cycles tracker" with an "All countries" filter.
     - One row per payroll group ("US entity - Payroll Connect", "Dec 1st - 15th, 2025"). Each row has a **segmented stage bar** showing the current stage (Submission / Approval / Submission & approval), a context action ("Upload G2N", "Review approval", "View report") and "Due in 6 days".
   - Chart: a stage progress bar, not a data chart.
   - Why premium: a pipeline-progress metaphor where colour encodes stage; dates set in brand blue.
10. **Deel (iOS) — Home** — [Mobbin](https://mobbin.com/screens/4bc2bbff-b459-494b-b1c0-9a49d9cf2b1e?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets:
      - A 2-column grid of status count tiles (Draft **1**, Pending invite 0, Invited 0, Onboarding 0, Ready to start 0, Active 0). Non-zero counts are in blue and zeros are grey.
      - A "People by country" card ("0 team members across 0 countries") with "Add people" and "Share".
      - A "Customize Home" button.
    - Chart: none.
    - Why premium: muted zeros pull the eye to the one non-zero count.
11. **Oyster (web) — Home** — [Mobbin](https://mobbin.com/screens/9de5c2bf-40a9-4946-bb19-bf8688891097?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets:
      - "Hello Jon," plus "Here's what we have for you today".
      - A **Requiring attention** card grouped by domain (Hire / Pay / Care). Each group shows either one actionable row ("1 Invoices awaiting approval", in a bordered row with a count chip) or a calm sentence ("You don't have any Hire tasks that require your attention").
      - An "Oyster tools" link grid and "Countries hired in 1" with a "Show map" toggle.
    - Chart: none.
    - Why premium: grey group headings, black body text and one bordered actionable row. An extremely restrained palette.
12. **Remote (web) — Home** — [Mobbin](https://mobbin.com/screens/9983bd5e-71e3-404f-aa36-57945de24e04?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "Great to see you, Sam Lee"; **Things to do (1)** ("Finish adding Alex Smith… pick up where you left off", timestamp "Yesterday", "View all >"); **Quick actions** tiles (Add new hire, Add multiple hires, Manage settings); illustrated "Recommended for you" cards.
    - Chart: none.
13. **Aboard (web) — Home** — [Mobbin](https://mobbin.com/screens/72cfde42-2730-40d1-9850-151a65f792dc?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets:
      - "Hello there, Sam" with quick-action chips (Add employee, Create post…).
      - A **Tasks** card with checked items and due dates ("Intro Meetings, Dec 12, 2025").
      - A personal-note sticky.
      - A **Birthdays — Upcoming** card (empty: "No upcoming birthdays this week").
      - A **Time-off Requests — "1 unhandled"** card with an avatar row "Alex Smith — Vacation, Tomorrow".
    - Chart: none.
    - Why premium: a card header with a pastel icon, title and one-line status ("1 unhandled").
14. **Workable (web) — Home** — [Mobbin](https://mobbin.com/screens/19b27e00-cc51-481f-85dc-74c8216171de?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets:
      - "Hello Samantha!"
      - A day agenda with a date switcher ("Tuesday 14 April 2026", ← →) and tabs Events 1 / Celebrations 0 / Holidays 0.
      - A **Timesheet** strip with a live timer "0h 44m 31s", a dark "Clock out" button and "Today · 44m in total: 10:11 AM - Ongoing".
      - **To-dos** (empty state: a check icon, "All done for today", "No pending items…").
      - A Jobs list.
    - Chart: none.
    - Why premium: the running timer and "in total" sentence give the clock widget real information without a chart.
15. **Employment Hero (web) — Dashboard** — [Mobbin](https://mobbin.com/screens/6ce8a2e2-e3c1-4676-9b78-5acf7fc3d377?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: Pay Slips, Company Feed (shout-outs, anniversaries) and **HR Metrics (TRIAL)** with tabs Headcount / Turnover / Diversity / Salary / Time to Hire. The Headcount tab shows a purple bar chart, "Total head count per month", Oct 2023 to Jan 2024.
    - Chart: bar.
    - Note: a counter-example. A generic monthly bar chart on Home, similar to what the NEVORA owner is rejecting.
16. **Remote (iOS) — Time off overview** — [Mobbin](https://mobbin.com/screens/a08f5065-dbcd-45f6-8e8e-1a5e0ddab412?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: an **Upcoming absences** card with rows of avatar, name, type ("Time off"), duration ("5 hours" / "19 days, 3 hours") and date ("Nov 24" / "Dec 1 - 26"), plus "View all". Below it, "All requests" grouped by month with an "Approved" status dot.
    - Chart: none.
    - Relevance: a "who's out soon" widget for an owner.

#### C. Employee pay and hours

17. **Gusto Mobile (iOS) — employee Home: Planned payday** — [Mobbin](https://mobbin.com/screens/fa4081e0-675f-467a-aa70-8e7b16148c00?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: a top card with "Planned payday" (small label), **"Thu, May 15"** (large), a "Tracking" outline pill, "Pay period: May 1 - May 15" and the link "Track paycheck status >". Below: a Wallet card (Spending account, Savings goals) and a Company Calendar row. Tab bar: Home / Pay / Wallet / Time off / Benefits.
    - Chart: none.
    - Why premium: one date as the hero, a dark brand header band behind the first card, and a single status pill.
18. **Gusto Mobile (iOS) — Home loading skeleton** — [Mobbin](https://mobbin.com/screens/b33cbe23-2e76-4efb-b47d-9739caf5b38f?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Shows grey skeleton blocks that mirror the payday card layout. A reference for the loading state.
19. **Gusto Mobile (iOS) — Pay: Year-to-date pay** — [Mobbin](https://mobbin.com/screens/20b5bac2-1b00-4c56-be48-ac1c81b7a8f5?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: a "Year-to-date pay (Jan 1st - May 11th)" card with a legend (Net pay, Federal taxes, State taxes, Other) and a donut chart labelled "Gross pay" in the centre (62% / 29% / 8%). Also "Direct deposit settings" with "Edit paycheck split".
    - Chart: donut (part-to-whole of gross pay).
    - Note: the chart answers a real question: where did my gross pay go?
20. **Upwork (iOS) — Work in progress (this week's timesheet)** — [Mobbin](https://mobbin.com/screens/d1ca59f3-c43a-4ec4-89fb-70d5c91aab9c?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: the title "Timesheet for Feb 10 - 16 (this week) | in progress" and a green link "When will I get paid?". A table Contract / Hours / Amount (rows such as "2:00 $16.80") with a totals row "2:00 $16.80" and the footnote "Note: this report is updated every hour."
    - Chart: none.
    - Why premium: an honest freshness note, an answer-the-question link and a plain table.
21. **DoorDash Dasher (iOS) — Earnings** — [Mobbin](https://mobbin.com/screens/63f22cfd-d488-4c4a-9e89-8299ca8ec389?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "This week" with **$15.40** (large) and the subline "Active 26 min • Dashed 27 min", a "View payout details" button, an "Earnings history" bar chart by week (one green bar) and a row "Nov 17 - Nov 23 $15.40 >".
    - Chart: bar (weekly history), secondary.
    - Why premium: the hero figure comes before the chart, with time-on-shift as the subline.
22. **Remote (iOS) — Tracking (week)** — [Mobbin](https://mobbin.com/screens/e8349e54-34b0-4f28-8543-22ad81cbb822?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: the header "Nov 17 - 23, 2025", "Week total: 8h" with a "View summary" pill, a Mon–Sun day strip with dots under days that have entries (today in a filled blue circle), "Day total: 8h" and an entry card "9:00 AM - 5:00 PM 8h" with a "WORK HOURS" chip. Floating clock button.
    - Chart: none (dots only).
    - Why premium: week total and day total as plain text; a dot per day replaces a bar chart.
23. **Toggl Track (iOS) — Reports, This Week** — [Mobbin](https://mobbin.com/screens/4f958c1d-2edb-4a43-befd-d2ee101a4599?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: filter chips (This Week, Team, Project, Client), "TRACKED HOURS", Total "0:32:32" (large), Billable "0:00:00" with a "0%" bar and Amount "0.00 USD", then a billable vs non-billable bar chart by day.
    - Chart: bar (secondary to the totals).
24. **Brick (iOS) — Weekly Activity** — [Mobbin](https://mobbin.com/screens/cf442781-3a85-4de9-8c0b-2a169eec4767?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "Last week / This week" tabs, "Avg Brick Time" **2h 51m** with "↘ 12% from last week", a daily bar chart (Sun–Sat) with a dashed **AVG reference line** and an "AVG" tag, and per-day cards below ("SAT, JUN 13 — 0h 0m, 0 sessions").
    - Chart: bar with a reference line.
    - Why premium: a monochrome slate palette, one comparison sentence and a reference line that gives the bars meaning.
25. **Strava (iOS) — You: This week** — [Mobbin](https://mobbin.com/screens/f8673140-fc82-48ce-b231-aea18cc854db?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "This week" with three figures (Distance 18.01 km / Time 1h 56m / Elevation 42 m) and a 12-week line with dots. The current week is highlighted with a filled orange dot, a vertical marker and the label "18 km".
    - Chart: a line of weekly totals (trend in context).
    - Why premium: the current week is placed against recent weeks, so the chart carries a comparison.
26. **Future Pro (iOS) — Home: This Week + Weekly Summary** — [Mobbin](https://mobbin.com/screens/02505ebf-b373-4f73-8a3a-d10d9ca3f409?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "This Week" grouped by day (Tuesday: "Morning Yoga Flow 18:51 >", Wednesday: "Running 45 min >"), "Edit Schedule" / "View History" buttons and "Weekly Summary" with two progress bars: "Workouts Completed 1/1" and "Active Minutes 18/45".
    - Chart: progress bars (done vs planned).
    - Why premium: progress against a plan rather than raw volume.
27. **Fi (iOS) — Rest, Week** — [Mobbin](https://mobbin.com/screens/1ae778ca-c247-4373-a9d1-d9773f944434?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: Day / Week / Month / Year tabs and "Feb 9 - 15". "Rest/day **6hr 10m**" (large) with secondaries Sleep/night 4h and Naps/day 1h. A **Timeline**: one horizontal 12AM–12AM bar per day (Fri–Thu) with filled segments where activity happened. A **Comparison** sentence: "…total rest time is stable the Feb 6 - 12 vs the Jan 31 - Feb 6."
    - Chart: a day-by-hour timeline strip (Gantt-like).
    - Relevance: the per-day 24h strip is a direct model for "coverage across the day/week". The comparison is written as a sentence.
28. **Airbnb (iOS) — Earnings** — [Mobbin](https://mobbin.com/screens/38a4bdf6-3733-4ec9-8276-819f864bc5dc?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: an alert card "Add a payout method" (Learn more / Set up payouts), an editorial headline **"You've made $0.00 this month"** (amount in grey, the rest in black, very large) and a monthly bar chart with the selected month as a black pill ("May").
    - Why premium: an oversized sentence-as-KPI.
29. **Linktree (iOS) — Earnings** — [Mobbin](https://mobbin.com/screens/07a41f12-66db-4900-b878-ffa032d83264?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: a key-value card with Pending / Next payout / Payout schedule / Lifetime, each with an info icon and a right-aligned value.
    - Chart: none.
30. **Whatnot (iOS) — Finances, Payouts** — [Mobbin](https://mobbin.com/screens/4d932004-a030-498c-869a-2cb0f70d218d?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "Account Balance $0.00" and a grey card with three states: "$0.00 available for payout", "$0.00 processing" and "Not eligible for early payout ⓘ". Payout History with "See All".
    - Chart: none.
31. **Turo (iOS) — Business, Earnings** — [Mobbin](https://mobbin.com/screens/304ac9ba-26c6-4263-ad55-a9767a209de5?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: a colour-keyed legend list (Trip earnings / Upcoming earnings / Reimbursements / Incentives / Missed earnings, each "$0" with ⓘ) and "Earning tips" links.
    - Chart: legend for a stacked chart, cropped above.
32. **Upwork (iOS) — My stats** — [Mobbin](https://mobbin.com/screens/ff243763-82e0-41a1-b63c-4d8c27fea8ba?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: the disclaimer "Stats are not updated in real-time and may take up to 24 hours…", "12-month earnings **$1,052**" with a "Transaction history" link and a "Job Success Score" ring at 100% ("Excellent", "As of Feb 12, updates daily").
    - Chart: one ring gauge.
33. **Fiverr (iOS) — Earnings** — [Mobbin](https://mobbin.com/screens/b255822a-f40d-49c4-8d52-f1143a65fbfb?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "$0 Available for withdrawal" in green and an Overview with Earnings / Completed Orders tabs and a smooth area chart (Jan–Jun).
    - Chart: area, low information value at this data volume.

#### D. Fintech and operations owner homes

34. **Mercury (web) — Home** — [Mobbin](https://mobbin.com/screens/675bf0a8-9737-4edf-997b-7b208bec0a96?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets:
      - "Welcome, Sam" and an action pill row (Send, Transfer, Deposit, Request, Upload bill), plus "Customize".
      - A **Mercury balance** card with **$1,778.90** (the cents set smaller and superscripted), a "Last 30 days" dropdown, money-in and money-out deltas ("↗ $40.37", "↘ −$179.86") and a single-series area line, with a chart/table toggle.
      - An Accounts list with right-aligned balances.
      - A **Bill Pay** card with a three-figure row (Outstanding / Overdue / Due soon) and "Inbox 0 items · $0 View >".
      - An **Invoicing** card (Overdue / Open).
    - Chart: one line on the hero card only.
    - Why premium: superscript cents, one blue accent, three-figure rows, near-monochrome.
35. **Stripe (web) — Balances overview** — [Mobbin](https://mobbin.com/screens/1a4d59a6-cd4a-4377-aec5-7b0ea3e3819a?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: a text ledger with rows "On the way to your bank account", "Upcoming payouts to your bank (estimated)", nested "On the way to your Stripe balance" and "Available in your Stripe balance", then Total. "Upcoming to your bank" has a "1 week" range selector ("10 Dec–17 Dec") and an explanatory sentence ("These amounts are estimated…"). A "Highlighted report" side card.
    - Chart: none.
    - Why premium: an accountant-style ledger, right-aligned figures and plain-language explanation of estimates.
36. **Square (web) — Home: Performance** — [Mobbin](https://mobbin.com/screens/73e78acc-e251-4502-b653-28e14fb40ccb?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "Performance — Updated Jul 27, 4:09 PM", a date range, a "vs Prior year" comparison selector, Banking (Balances $30.00, Checking), Sales (Net Sales $1 with a green ▲, Transactions 1) as a line chart, and a table "Gross sales … +$1 ▲ vs Prior year".
    - Chart: line (secondary).
    - Note: an explicit comparison selector and freshness timestamp.
37. **Shopify (web) — Home** — [Mobbin](https://mobbin.com/screens/a14400bb-6617-4890-af09-01c012c69998?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: a compact KPI strip at the top ("All channels, Last 30 days": Sessions 61, Total sales $827, Orders 5, Conversion rate 0%), each with a tiny inline sparkline; a centred greeting "Good morning! Let's continue growing your business."; an "Ask anything…" bar; **action chips with counts**: "Fulfill orders 4", "Capture payments 1".
    - Chart: sparklines only.
    - Why premium: KPIs kept small in one line; the hero is the greeting plus the "what to do" chips.
38. **Shopify (web) — Home, KPI expanded** — [Mobbin](https://mobbin.com/screens/67c692cd-8113-4701-9429-02f417328bef?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: clicking a KPI ("Sessions 65") opens "Sessions over time" with the current period as a solid line and the **previous period dotted** (legend: Jun 14–Jul 14, 2026 vs May 14–Jun 13, 2026). Also "Live visitors 0".
    - Chart: line with a previous-period comparison.
39. **Shopify (web) — Analytics dashboard** — [Mobbin](https://mobbin.com/screens/b05d31da-98af-42f1-9d27-a833f94778f7?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: a row of KPI cards (Gross sales $1,009.40, Returning customer rate 66.66%, Orders fulfilled 4, Orders 5), each with a sparkline. Then a large "Total sales over time" chart with a "Total sales breakdown" ledger table and a horizontal-bar "Total sales by product".
    - Chart: KPI sparklines, line, ring, horizontal bars.
40. **Shopify (web) — Live View** — [Mobbin](https://mobbin.com/screens/ebf992f2-c7b2-4275-8adf-1c92c173fc6f?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "Live View • Just now"; tiles Visitors right now / Total sales / Sessions / Orders; **Customer behavior** as three stage counts (Active carts / Checking out / Purchased); a globe.
    - Relevance: a "right now" status pattern (stage counts) that maps to Scheduled / Clocked in / On break / Done.
41. **HoneyBook (web) — Finance overview** — [Mobbin](https://mobbin.com/screens/db0408d8-b02f-48b3-9bb4-c9df51b7d710?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "HoneyBook payments, Jan 1–Dec 31, 2026" with a status legend that doubles as KPI row: Paid (4) **$19,140.74**, Processing (0) $0, Overdue (1) **$11,915.00**, Upcoming (1) $5,518.50. A stacked monthly bar (green paid, red overdue, grey upcoming), "Last updated 43 minutes ago", "View payments >" and a Yearly revenue goal card.
    - Chart: stacked bar by status.
    - Why premium: the legend is also the KPI row, each status carries count and amount, and there is a freshness stamp.
42. **Revolut Business (web) — Home** — [Mobbin](https://mobbin.com/screens/ce86e78a-f8da-40a6-b6c2-a7278202f23e?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: an account balance (S$1.00) with Details / Move / Add money, a recent transactions table (To / Date / Created by / Status / Amount) and a right-hand "Widgets" rail in edit mode (Total assets S$2.99, Invoices list, Cards, Trending rewards) with remove (–) handles.
    - Chart: none.
    - Why premium: a dark, dense, corporate table with a customizable widget rail.
43. **Wise (web) — Home** — [Mobbin](https://mobbin.com/screens/d104a8bc-bc31-484d-80e8-2c9a2cb1e796?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "Total balance 93.09 SGD", action pills (Send, Add money, Request), an account card with per-currency sub-balances and a Transactions list.
    - Chart: none.
44. **PayPal (web) — Business home** — [Mobbin](https://mobbin.com/screens/d60f6a9f-c43e-4126-af9f-e709fe8eb7a3?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "Hi Alex, Welcome back — What do you want to get done today?", three setup cards (one with a "Required" pill), "PayPal balance $0.00 USD Available", Quick links and "Insights — Last 7 days — Money in".
    - Chart: none visible.

#### D2. Attendance, live clock and week roster (from a late search that got through the rate limit)

53. **7shifts (web) — Lates / Attendance** — [Mobbin](https://mobbin.com/screens/66c3e5cd-85f3-43d1-adbb-c01916ba6112?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets:
      - Tabs Lates / Attendance / Dropped Shifts and Shift Bids.
      - A table Employee / Lates / Shifts / Late %. The example row reads Sam Lee, Lates **1** "↑ 1 last week", Shifts **5** "↑ 5 last week", Late % in a pink pill "20%" with "↑ 20% last week". "Total: 1 employee".
      - A row of five "award" slots: Most Reliable / Most Eager / Most Sick Days / Most Often Late / Most Dropped Shifts, each with an avatar and a name link.
      - Most Engaged / Least Engaged cards with empty states.
    - Comparison: every figure carries a "vs last week" subline.
    - Chart: none.
    - Why premium: a figure with a tiny delta subline; colour only on the Late % pill.
54. **Deputy (web) — Analytics: Attendance & absence** — [Mobbin](https://mobbin.com/screens/a94b862d-1c9d-4cdf-b7a5-299fa1144bdd?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: three centred KPIs, each with a share-of-total subline in a muted accent: **No shows 15** ("60.0% of all shifts"), **Late arrivals 3** ("12.0% of all shifts") and **Early departures 4** ("16.0% of all shifts"). Below them, a line chart "No shows, Late arrivals & Early departures by week" in % with three series. Export and "Make a copy" actions.
    - Chart: multi-line, secondary to the three KPIs.
    - Why premium: large thin numerals, generous whitespace and a percentage-of-shifts subline that normalises the count.
55. **Remote (web) — Team absences** — [Mobbin](https://mobbin.com/screens/971c1072-ede8-40c4-9efc-cd0ff309c3b0?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets:
      - A two-week day-column strip ("November 2025", a Today button, ‹ ›) with today highlighted in a warm tint and absence bars as avatar pills spanning days.
      - A right rail with **Team wellbeing** ("Looks like your team is well rested — All your team members are taking time off regularly. When someone goes 3 months without taking a break, we'll notify you here.").
      - **Pending requests** (empty: "No time off requests — We'll let you know when someone asks for time off.", "View all").
      - **Upcoming public holidays** ("No public holidays in the next 60 days").
    - Chart: none (calendar strip).
    - Why premium: the "insight sentence" card (wellbeing) and calm empty states.
56. **Sweatpals (web) — Team: Time Clock** — [Mobbin](https://mobbin.com/screens/8b40935f-31fa-466a-a1b6-d19dabd42f07?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: "Select Staff Member" with a search and a CLOCK IN / CLOCK OUT button per row. A row that is clocked in shows a green "On Clock" pill and "Since 5:13 PM". The right panel, **On the Clock**, has a green "1 active" badge and lists "Alex Smith — Since 5:13 PM".
    - Chart: none.
    - Relevance: the clearest shipped "who's clocked in right now" list found (a fitness-studio ops tool, dark theme).
57. **Fresha (web) — Team: Scheduled shifts (week)** — [Mobbin](https://mobbin.com/screens/b8de201c-7704-499d-a678-3a6277217219?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets:
      - Week roster "11 - 17 Aug, 2024" with "This week" and ‹ ›.
      - Each day header carries the **day's total scheduled hours** ("Mon, 12 Aug — 21h 55mins"; "Sun, 11 Aug — 0h").
      - Each person row carries the **person's weekly total** ("Alex Smith 38h", "Alex Lee 77h 30min", "Wendy Smith — No shifts").
      - Shift chips "10am - 7pm", a hatched "Sick leave 9am – 5pm" block and a hatched "Public Holiday" column.
    - Chart: none.
    - Why premium: totals sit in the headers instead of in a separate chart; hatching marks unavailable time.
58. **Square (web) — Staff: Availability** — [Mobbin](https://mobbin.com/screens/10dfaf1b-fa80-4934-9fb4-c609ef88b61f?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
    - Widgets: a team member × weekday grid of pale-green "Available 8 am – 8 pm" chips; empty cells are unavailable.
    - Chart: none.
    - Relevance: low-ink availability matrix.

#### E. Vendor documentation fallback (apps with no Mobbin results)

45. **When I Work — manager Dashboard (web)** — [When I Work Help: Using the Dashboard](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer)
    - Documented cards:
      - **Today's Schedule**: a shift preview. Clicking a shift offers "report an absence, move the shift to open, or find a replacement".
      - **Today's Snapshot**: today's items that may need attention, each with a "view" link. "Time Tracker" compares scheduled shifts with clocked-in hours.
      - **Attendance Notices**: alerts with "Clear All Notices" and a type filter.
      - **Coverage**: a colour-coded bar graph of published OpenShifts or Assigned Shifts by position, schedule or job site, plus a weekly totals table.
      - **Worked Labor Cost**: a bar graph and table with each position's percentage of total.
      - **Pay Period Complete**: a "Close Pay Period" button.
      - **Pay Period Forecast**: a chart of scheduled vs worked hours. "Projected" is worked hours through yesterday plus remaining scheduled hours. "Difference" is scheduled vs projected, as a percentage.
    - Cards can be hidden or reordered.
46. **When I Work — mobile "Also Working"** — the mobile dashboard's "Also Working" section shows who is scheduled and who is clocked in or out (per search-result summary of [When I Work Help: Tracking Scheduled Users](https://help.wheniwork.com/articles/tracking-scheduled-employees/?mode=grid). A direct fetch returned 404, so the wording is unverified).
47. **Homebase — redesigned dashboard** — "View your team's status and see who's on their shift or who's late, and get an overview of today's sales and labor costs compared to yesterday and the prior week" ([Homebase product updates](https://joinhomebase.com/product-updates), via search snippet; a direct fetch returned 404). A third-party review says the Manager View lists "who's clocked in and when they arrived, as well as who's late", but not who is currently at a location, and early/late has to be checked by hand ([BuddyPunch review](https://buddypunch.com/blog/homebase-review)). Employee app: hours, estimated pay and actual earnings; the marketing screenshot shows "this pay period's earnings" with a Cash Out button ([Homebase time tracking](https://www.joinhomebase.com/payroll/time-tracking); vendor marketing).
48. **7shifts — Overview dashboard** — a Sales vs Labor graph of projected vs actual. Hovering a day shows actual vs projected sales, actual vs scheduled labor cost, actual labor % and SPLH. There is also an AI daily summary built from log-book entries, sales and labor ([7shifts KB Overview Dashboard](https://kb.7shifts.com/hc/en-us/articles/4417519711251), via search snippet; direct fetch 403). The mobile app has the same Sales vs Labor graph ([7shifts KB mobile overview](https://kb.7shifts.com/hc/en-us/articles/48276402521619-Overview-dashboard-in-the-7shifts-mobile-app), snippet).
49. **Square Team (employee app)** — the main screen lets employees see hours worked and estimated earnings for the current pay period, clock in/out and view shifts. Earnings are labelled as estimated gross weekly earnings. The App Store listing mentions a "Weekly Snapshot" of when and where team members are scheduled ([Square Team App for Team Members](https://developer.squareup.com/help/ie/en/article/7060-square-team-app-for-team-members); [App Store](https://apps.apple.com/us/app/-/id1435368303), via search summary).
50. **Gusto — upcoming payroll** — upcoming payrolls show the run-by date and payday. The deadline is 4 pm PT on the run-by date. Reminders from the Home "Upcoming" section can be synced to a calendar ([Gusto: Run a regular payroll](https://support.gusto.com/article/999754831000000/run-a-regular-payroll-for-admins), via search summary).
51. **Deputy — Analytics** — pre-built reports: "Schedule, Timesheets & Sales comparison" (scheduled vs worked hours against sales), "Attendance & absence", "Compare team attendance to ensure coverage" and "Spot overtime trends" ([Deputy Analytics](https://www.deputy.com/features/analytics)).
52. **Connecteam** — an App Store release note says users can customize homepage widgets. I found no documentation of a specific next-shift or time-clock widget ([App Store listing](https://apps.apple.com/app/id1121613912), via search summary).

### Inferences
- The owner homes in this set split into two families. The "inbox" family (Gusto, Deel, Oyster, Deputy, Remote, Aboard) answers "what needs me". The "money ledger" family (Mercury, Stripe, HoneyBook, Square, Shopify) answers "where do I stand vs before". NEVORA has no sales data, so its owner home maps naturally onto the inbox family plus a labour/time ledger.
- Charts on these homes are almost always secondary. They come after a large figure and a comparison sentence (DoorDash, Brick, Mercury, Shopify), or they appear only on drill-down (Shopify KPI expand).
- Where charts do appear, they carry a comparison: previous period dotted (Shopify), an average reference line (Brick), done vs planned (Future Pro, When I Work Pay Period Forecast) or the current week against 12 weeks (Strava). A bare bar series without a comparison appears only in Employment Hero and Fiverr, which read weakest.

### Gaps
- No Mobbin captures for Homebase, When I Work, Connecteam, Square Team, Rippling, Ramp, Linear or 7shifts' dashboard. Searches for these returned 429, or the app was not in the results. Vendor fallback descriptions rely partly on search snippets because several help pages returned 403/404 to the fetcher.
- The only shipped "who's on the clock right now" list on Mobbin is Sweatpals (entry 56), a fitness-studio ops tool, not a scheduling vendor. No Mobbin screen combines Scheduled / Clocked in / Late in one widget; When I Work and Homebase describe that only in help text.
- Mobbin captures use empty sandbox data, so data-dense states (many late employees, overtime) are not visible.

## Q2. Recurring patterns for an owner's TODAY

### Takeaway
Shipped owner "today" widgets are mostly lists and counts with one action each: a triage inbox with count badges, a today's-schedule or agenda list, live status counts, and the next money/payroll deadline. None of the workforce references uses an hour-by-hour bar chart of headcount as the primary today widget.

### Cited Findings
- **Triage inbox with count badges and one action per row**: Deel "For you today: To-dos that require your attention" (Expense approvals 71, Time tracking submissions 9…) ([Mobbin](https://mobbin.com/screens/d784bbd9-d9ff-4f4b-be16-20eca82fb631?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Oyster "Requiring attention" grouped by Hire/Pay/Care ([Mobbin](https://mobbin.com/screens/9de5c2bf-40a9-4946-bb19-bf8688891097?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Deputy "Needs Attention / Needs Approval / What's happening?" ([Mobbin](https://mobbin.com/screens/a492a27e-bb67-4d8d-b5c2-fa206dbbde13?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Gusto "Tasks" with Priority sort ([Mobbin](https://mobbin.com/screens/1a6001a9-476b-4011-8e29-c2b84efbf2fb?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Shopify action chips "Fulfill orders 4 / Capture payments 1" ([Mobbin](https://mobbin.com/screens/a14400bb-6617-4890-af09-01c012c69998?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); When I Work "Today's Snapshot" and "Attendance Notices" ([help](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer)).
- **Calm "all clear" empty states that confirm nothing is pending**: Deputy "Great Job! You are all clear, nothing else to approve today."; Workable "All done for today" ([Mobbin](https://mobbin.com/screens/19b27e00-cc51-481f-85dc-74c8216171de?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Oyster "You don't have any Hire tasks that require your attention".
- **Live status as stage counts**: Shopify Live View "Active carts / Checking out / Purchased" ([Mobbin](https://mobbin.com/screens/ebf992f2-c7b2-4275-8adf-1c92c173fc6f?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Deel iOS status tiles with muted zeros ([Mobbin](https://mobbin.com/screens/4bc2bbff-b459-494b-b1c0-9a49d9cf2b1e?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Homebase "who's on their shift or who's late" ([Homebase](https://joinhomebase.com/product-updates)); When I Work "Also Working" scheduled vs clocked in ([help](https://help.wheniwork.com/articles/tracking-scheduled-employees/?mode=grid)).
- **Today's schedule as an actionable list**: When I Work "Today's Schedule", where clicking a shift offers report absence / move to open / find replacement ([help](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer)); Workable day agenda with a date switcher ([Mobbin](https://mobbin.com/screens/19b27e00-cc51-481f-85dc-74c8216171de?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Jobber current visit card ([Mobbin](https://mobbin.com/screens/c3fc8f9e-52c4-465b-a55c-b7ac5eeec9a8?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **Done-vs-planned summary sentence**: Jobber "1 visit worth … / 0 visits complete" ([Mobbin](https://mobbin.com/screens/c3fc8f9e-52c4-465b-a55c-b7ac5eeec9a8?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); When I Work "Time Tracker compares scheduled shifts with clocked-in hours" ([help](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer)).
- **Today vs yesterday/prior week labour figure**: Homebase "today's sales and labor costs compared to yesterday and the prior week" ([Homebase](https://joinhomebase.com/product-updates), snippet).
- **Who's out soon**: Remote "Upcoming absences" ([Mobbin](https://mobbin.com/screens/a08f5065-dbcd-45f6-8e8e-1a5e0ddab412?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Aboard "Time-off Requests — 1 unhandled — Alex Smith, Vacation, Tomorrow" ([Mobbin](https://mobbin.com/screens/72cfde42-2730-40d1-9850-151a65f792dc?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).

### Inferences
- For NEVORA's owner TODAY, the evidence supports replacing "People scheduled by hour" with three widgets:
  1. **Right now**: stage counts (Scheduled · Clocked in · Late/not in · On break), with the late names listed and one action each.
  2. **Needs you**: a count-badged list (open shifts unfilled today, time-off requests, timecard exceptions, swap requests) with an "all clear" state.
  3. **Today's labour**: scheduled hours vs clocked hours so far, written as a sentence plus a thin progress bar.
- If a day-shape visual is kept, Fi's 24-hour timeline strip ([Mobbin](https://mobbin.com/screens/1ae778ca-c247-4373-a9d1-d9773f944434?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)) suggests a coverage band showing gaps (open seats) rather than headcount bars. That is my extrapolation from a non-workforce app.

- **Attendance with deltas, normalised by shifts**: 7shifts Lates table "1 ↑ 1 last week", "Late % 20%" ([Mobbin](https://mobbin.com/screens/66c3e5cd-85f3-43d1-adbb-c01916ba6112?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Deputy "No shows 15 — 60.0% of all shifts", "Late arrivals 3 — 12.0% of all shifts" ([Mobbin](https://mobbin.com/screens/a94b862d-1c9d-4cdf-b7a5-299fa1144bdd?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **"On the clock" live list**: Sweatpals "On the Clock — 1 active — Alex Smith, Since 5:13 PM" ([Mobbin](https://mobbin.com/screens/8b40935f-31fa-466a-a1b6-d19dabd42f07?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).

### Gaps
- The only shipped "who's clocked in now" list on Mobbin came from Sweatpals (a fitness-studio ops tool). Scheduling vendors such as Homebase and When I Work describe this only in help text.

## Q3. Recurring patterns for THE WEEK (owner)

### Takeaway
Week-level owner widgets in shipped products answer "are we on plan?": scheduled vs worked/projected hours for the pay period, coverage or open shifts by role, pay-period or payroll-cycle status with a deadline, and money due/overdue split by status. When a chart is used, it always carries a comparison (projected vs scheduled, prior period, stage).

### Cited Findings
- **Pay period forecast**: When I Work "Pay Period Forecast" charts scheduled vs worked hours, with "Projected = worked through yesterday + remaining scheduled" and "Difference %" ([help](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer)).
- **Coverage by position/location**: When I Work "Coverage", a colour-coded bar of OpenShifts vs Assigned Shifts by position, with weekly totals table ([help](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer)).
- **Labour cost share**: When I Work "Worked Labor Cost", each position's % of total ([help](https://help.wheniwork.com/articles/using-the-dashboard-scheduling-and-attendance-computer)); 7shifts actual vs scheduled labour cost and labour % ([7shifts KB](https://kb.7shifts.com/hc/en-us/articles/4417519711251)).
- **Payroll stage tracker with deadline**: Deel "Cycles tracker" segmented stage bar plus "Due in 6 days" ([Mobbin](https://mobbin.com/screens/d2510c24-f126-4a98-abd6-15786833f009?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); 7shifts Pay Periods "Ready for review — 0/2 location timesheets closed" ([Mobbin](https://mobbin.com/screens/d956209b-2bdd-4378-a108-7c4376ad0a69?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Gusto "Upcoming — Payroll — Thu Jan 1" ([Mobbin](https://mobbin.com/screens/1a6001a9-476b-4011-8e29-c2b84efbf2fb?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)) and run-by date + payday ([Gusto help](https://support.gusto.com/article/999754831000000/run-a-regular-payroll-for-admins)).
- **Status-split money figures**: HoneyBook Paid / Processing / Overdue / Upcoming each with count and amount ([Mobbin](https://mobbin.com/screens/db0408d8-b02f-48b3-9bb4-c9df51b7d710?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Mercury Bill Pay Outstanding / Overdue / Due soon ([Mobbin](https://mobbin.com/screens/675bf0a8-9737-4edf-997b-7b208bec0a96?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Stripe "Upcoming to your bank" ledger for a 1-week range ([Mobbin](https://mobbin.com/screens/1a4d59a6-cd4a-4377-aec5-7b0ea3e3819a?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **KPI with prior-period comparison**: Shopify KPI strip with sparklines that expands into current vs previous period (dotted) ([Mobbin](https://mobbin.com/screens/67c692cd-8113-4701-9429-02f417328bef?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Square "vs Prior year" selector with ▲ deltas and an "Updated…" timestamp ([Mobbin](https://mobbin.com/screens/73e78acc-e251-4502-b653-28e14fb40ccb?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Mercury in/out deltas for "Last 30 days".
- **Totals in the roster headers, not in a chart**: Fresha shows per-day scheduled hours in the column headers and per-person weekly totals in the row headers ("Alex Smith 38h"; "Wendy Smith — No shifts") ([Mobbin](https://mobbin.com/screens/b8de201c-7704-499d-a678-3a6277217219?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **Insight sentence instead of a chart**: Remote "Team wellbeing — Looks like your team is well rested… When someone goes 3 months without taking a break, we'll notify you here." ([Mobbin](https://mobbin.com/screens/971c1072-ede8-40c4-9efc-cd0ff309c3b0?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Fi "total rest time is stable the Feb 6 - 12 vs the Jan 31 - Feb 6" ([Mobbin](https://mobbin.com/screens/1ae778ca-c247-4373-a9d1-d9773f944434?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **Week attendance KPIs normalised by shifts**: Deputy No shows / Late arrivals / Early departures as count plus "% of all shifts", with a weekly trend line below ([Mobbin](https://mobbin.com/screens/a94b862d-1c9d-4cdf-b7a5-299fa1144bdd?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); 7shifts per-person lates with "vs last week" deltas ([Mobbin](https://mobbin.com/screens/66c3e5cd-85f3-43d1-adbb-c01916ba6112?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **Freshness stamps**: HoneyBook "Last updated 43 minutes ago", Square "Updated Jul 27, 4:09 PM", Upwork "this report is updated every hour" ([Mobbin](https://mobbin.com/screens/d1ca59f3-c43a-4ec4-89fb-70d5c91aab9c?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).

### Inferences
- For NEVORA's owner WEEK, the strongest no-sales equivalents are:
  1. **Hours: scheduled vs projected for this pay period**, as a figure plus a difference % (When I Work model). A thin bar or done/planned meter is optional.
  2. **Coverage**: open seats remaining this week by day or role, with a "Fill" action.
  3. **Payroll prep status**: pay period dates, a stage (timecards open / ready for review / exported), "X of Y timecards approved" and the deadline ("Due in N days").
  4. Optional **overtime risk**: people projected over 40h. This one is my inference; the closest documented items are Deputy's "Spot overtime trends" and "Penalty rates & overtime" ([Deputy](https://www.deputy.com/features/analytics)).
- A freshness line ("Updated 2 min ago") is a cheap credibility signal seen across premium finance UIs.

### Gaps
- No Mobbin screen of a weekly labour-hours chart from a scheduling vendor was retrievable. The When I Work Pay Period Forecast is documented in text only.

## Q4. Recurring patterns for an EMPLOYEE's week, hours and pay

### Takeaway
Employee homes lead with the next payday or pay-period status (Gusto Mobile), the current or next shift (Jobber, Grab), a live clock with a "today in total" line (Workable) and week-to-date hours or earnings as one big figure with a small subline (DoorDash, Remote, Upwork, Square Team). Weekly bar charts, when present, sit below the figure and add a comparison (average line, prior weeks).

### Cited Findings
- **Next payday card**: Gusto Mobile "Planned payday Thu, May 15 — Tracking — Pay period: May 1 - May 15 — Track paycheck status" ([Mobbin](https://mobbin.com/screens/fa4081e0-675f-467a-aa70-8e7b16148c00?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **Pay-period hours plus estimated earnings on Home**: Square Team ([Square help](https://developer.squareup.com/help/ie/en/article/7060-square-team-app-for-team-members)); Homebase employee app hours, estimated pay and actual earnings ([Homebase](https://www.joinhomebase.com/payroll/time-tracking)); Rippling shows completed hours for the current pay period in the Time app (per a third-party-hosted employee guide, [PDF](https://spark.nexcess.com/wp-content/uploads/2026/02/Rippling-Employees-Time-Off-Attendance.pptx.pdf); not official).
- **Week-to-date earnings as hero with time subline**: DoorDash "This week $15.40 — Active 26 min • Dashed 27 min" ([Mobbin](https://mobbin.com/screens/63f22cfd-d488-4c4a-9e89-8299ca8ec389?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **This week's timesheet as a table with "When will I get paid?"**: Upwork ([Mobbin](https://mobbin.com/screens/d1ca59f3-c43a-4ec4-89fb-70d5c91aab9c?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **Week total plus day dots**: Remote "Week total: 8h" with dots on days that have entries ([Mobbin](https://mobbin.com/screens/e8349e54-34b0-4f28-8543-22ad81cbb822?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **Live clock widget with total**: Workable "0h 44m 31s — Clock out — Today · 44m in total: 10:11 AM - Ongoing" ([Mobbin](https://mobbin.com/screens/19b27e00-cc51-481f-85dc-74c8216171de?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **Progress vs plan**: Future Pro "Workouts Completed 1/1, Active Minutes 18/45" ([Mobbin](https://mobbin.com/screens/02505ebf-b373-4f73-8a3a-d10d9ca3f409?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **Comparison to last week**: Brick "2h 51m ↘ 12% from last week" with an AVG line ([Mobbin](https://mobbin.com/screens/cf442781-3a85-4de9-8c0b-2a169eec4767?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Strava current week highlighted against 12 weeks ([Mobbin](https://mobbin.com/screens/f8673140-fc82-48ce-b231-aea18cc854db?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **Payout states as key-value lines**: Linktree Pending / Next payout / Payout schedule ([Mobbin](https://mobbin.com/screens/07a41f12-66db-4900-b878-ffa032d83264?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Whatnot available / processing / early payout eligibility ([Mobbin](https://mobbin.com/screens/4d932004-a030-498c-869a-2cb0f70d218d?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **Estimates labelled honestly**: Square says earnings are "estimated gross weekly earnings and may not reflect actual wages" ([Square help](https://developer.squareup.com/help/ie/en/article/7060-square-team-app-for-team-members)); Stripe says "These amounts are estimated…" ([Mobbin](https://mobbin.com/screens/1a4d59a6-cd4a-4377-aec5-7b0ea3e3819a?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)); Upwork says "updated every hour".

### Inferences
- For NEVORA's employee home, the evidence supports replacing the weekly hours bar chart with:
  1. A **Next shift** card (time, location, role, "Clock in" when in window).
  2. A **This week: 18.5 of 32 scheduled hours** line with a thin done/planned bar, plus day dots for worked, scheduled and off days.
  3. A **Pay period** card (dates, next payday, hours so far, "estimated" label).
  4. **Open shifts you can pick up** (count plus first two).
- Pay estimates should stay opt-in (matching NEVORA's pending R2-4 decision) and be labelled as estimates.

### Gaps
- I couldn't retrieve Mobbin captures of Homebase, When I Work, Square Team or Connecteam employee homes, so the hourly-worker app references come from documentation plus gig apps (DoorDash, Grab) and Gusto Mobile.

## Q5. Which patterns use no chart at all

### Takeaway
Most of the premium owner and employee widgets found here use no chart. They rely on large figures, count badges, status pills, key-value ledgers, progress meters and calm empty states. Charts appear mainly on analytics drill-downs or as one secondary chart under a hero figure.

### Cited Findings
- **No chart**:
  - Gusto web Home (tasks + upcoming)
  - Gusto Mobile payday card
  - Deel For you today and Payments tracker
  - Deel iOS status tiles
  - Oyster Requiring attention
  - Deputy Needs Attention / Approval
  - Remote Things to do, Upcoming absences and Team absences
  - 7shifts Lates table (with vs-last-week deltas)
  - Sweatpals On the Clock list
  - Fresha week roster with day and person totals in headers
  - Aboard Time-off Requests
  - Workable timesheet timer
  - 7shifts Pay Periods
  - Jobber Confirm payroll and iOS Home summary
  - Grab Booking Planner
  - Upwork this-week timesheet
  - Remote week total
  - Linktree and Whatnot payouts
  - Stripe Balances
  - Wise and Revolut Business homes
  
  All are linked in Q1 above.
- **Non-data-chart progress only** (stage or done/planned bars): Deel Cycles tracker, Future Pro Weekly Summary, Toggl billable % bar.
- **Sparklines only**: Shopify Home KPI strip ([Mobbin](https://mobbin.com/screens/a14400bb-6617-4890-af09-01c012c69998?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).
- **One secondary chart with a comparison**: Mercury balance line, Brick bars with AVG line, Strava 12-week line, Shopify previous-period dotted line, HoneyBook stacked status bars, DoorDash earnings history, When I Work Pay Period Forecast.
- **Chart-led widgets without a comparison** (the weakest references): Employment Hero headcount bars ([Mobbin](https://mobbin.com/screens/6ce8a2e2-e3c1-4676-9b78-5acf7fc3d377?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)) and Fiverr earnings area ([Mobbin](https://mobbin.com/screens/b255822a-f40d-49c4-8d52-f1143a65fbfb?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)).

### Inferences
- The owner's complaint that NEVORA's charts "carry no important information" matches the pattern in this set. Premium homes put the answer in text and numbers and use a chart only when it shows a comparison the number alone cannot.
- Shared visual traits behind "premium/corporate" in these references (my assessment):
  - One accent colour, used for status or action only.
  - Big tabular figures with small labels; superscript cents (Mercury).
  - Muted zeros (Deel iOS).
  - Right-aligned numbers in ledgers (Stripe, Linktree).
  - Freshness stamps.
  - Calm, specific empty states.
  - Two-column web layout with an "upcoming" rail (Gusto, Deel, Mercury).

### Gaps
- "Premium" is a subjective judgment. No source quantifies it.
