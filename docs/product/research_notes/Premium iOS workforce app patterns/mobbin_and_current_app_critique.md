# Mobbin references and a critique of the current NEVORA iPhone app (December 5, 2026)

Source: Mobbin iOS screen search (no workforce-scheduling apps are indexed; the closest comparables are field-service,
calendar, gig-worker and small-business apps), plus simulator screenshots of the current build on branch
`claude/ios-employee-swiftui` at 77e42f4e8 with fictional data.

## Mobbin references

| Pattern | Reference | What to take |
|---|---|---|
| Small-business field app tab structure | [Jobber Home](https://mobbin.com/screens/7c26cbf3-c152-4731-b827-e411bcbd5cc7) | Tabs: Home · Schedule · Timesheet · Search · More. Schedule is a first-class tab for the owner, with a floating + to create. Home opens with a setup checklist, then "Business health" for this week. |
| Schedule with Day / List / Map switch | [Jobber List](https://mobbin.com/screens/2ed89ad5-4fb9-4c08-8a4a-fe521a09bfe9), [Jobber Day](https://mobbin.com/screens/24ab3c7e-2d5b-4cc2-814a-a19f632407a8) | A week strip with the selected day, a segmented control for views, a person filter ("Alex Smith 1/1"), a floating + button. |
| Creating a shift/job in one sheet | [Jobber New job](https://mobbin.com/screens/be53c898-e1ac-43fa-bcb5-2b257c70e901) | Month calendar, start/end time fields, repeat, team picker and one Save button in one scrolling sheet. |
| Detail with primary actions on top | [Jobber request](https://mobbin.com/screens/31d2f003-1b0b-41b4-9e38-a51b2c78353a) | Status chip, title, location with Directions, then two primary actions and an overflow, then tabs. |
| Multi-day column calendar | [Outlook 3-day](https://mobbin.com/screens/f31a7a00-c2da-40ab-aa35-1b92cd641ae5), [Amie week](https://mobbin.com/screens/69b1c69c-76f8-4543-b8f3-b2ce67c7e1ac) | Pinch or switch between 1, 3 and 7 columns; "now" line; colour by category (position or location for NEVORA). |
| Editing a whole week as a draft | [Ladder "This Week"](https://mobbin.com/screens/9b260c67-2a4a-40a3-b78b-6e12aa1af807) | The week opens as an editable plan: reorder/move items between days, Undo and Redo, "Restore Original", and one confirm. This maps directly to building a draft week and publishing it. |
| Week list with status per day | [Garmin workout schedule](https://mobbin.com/screens/6b9b2400-174d-42f9-ba44-eebd8ea64f22) | Day tiles on the left, title and status ("Completed", "Next Workout"), week pager on top. Good for the Employee "My week". |
| Setup checklist on Home | [Shopify "Get ready to sell"](https://mobbin.com/screens/27c8fc98-3a93-4025-90e4-55bba0a7be69) | A collapsible checklist with done/not-done circles: add people, set up locations, Clocker, publish the first week, choose a plan. |
| Hub of compact cards with one number each | [Whatnot Seller Hub](https://mobbin.com/screens/0b02b65b-45de-49f7-a8a8-83fe8ec09be2) | Two-column cards (Payouts, Orders) with a single figure and a chevron; zeros shown as "—" rather than a wall of 0s. |
| Weekly pay breakdown | [DoorDash Dasher week](https://mobbin.com/screens/1371715f-7794-424b-8b4d-00bc11a8b620), [Cash App earnings](https://mobbin.com/screens/380b2a2b-e241-4dae-8783-5e11691f4209) | One big amount, line items with info buttons, an explanatory note, then per-day rows. A bar chart by day for the period. |
| Trust-first trial explanation | [5 Minute Journal "How your free trial works"](https://mobbin.com/screens/0b03c06a-63c8-43dd-87ed-58fecc57f0a1), [Jomo](https://mobbin.com/screens/355c903b-4580-4f82-bd8f-0c46195fa434) | A timeline (Today · reminder before end · day 30), Restore purchase, Terms and Privacy visible, "We'll notify you before your trial ends". Avoid consumer dark patterns seen elsewhere (fake discounts, pre-selected annual, weekly pricing). |

## Critique of the current app (Impeccable audit: hierarchy, spacing, accessibility, states)

Screens: Owner Home (top and scrolled), Employee Home, Employee Time week.

### Owner Home

- **First impression:** the teal hero with "Hi, Ana" and three tiles reading 0 · 0 · 0 is the loudest thing on the
  screen, and it says nothing actionable. Three zeros look like a broken dashboard.
- **Hierarchy:** "Your company" repeats facts the Owner already knows (company name, role, list of locations) and
  pushes the one useful row (Team) to the middle. Free trial status is buried at the bottom of that card.
- **Web handoffs:** "On the web · Schedule · opens in Safari" and "Set it up on the web" make the app feel like a
  companion, not the product. Schedule is the core job and it has no tab.
- **Navigation:** Owner tabs are Home · Requests · More. Comparable owner apps make Schedule (and often Team/Timesheet)
  first-class tabs with a floating create button.
- **Empty states:** "No shifts are scheduled today" is honest but offers no next step (Build this week).
- **Opportunities:** replace the zero tiles with a "Today" strip (who's on now, who's late, open shifts, labor hours),
  showing "—" or a single sentence when nothing applies; a setup checklist until the company is ready (people added,
  Clocker set up, first week published, plan chosen); Schedule tab with week builder; approvals with swipe actions.

### Employee Home

- **Works well:** the "Next shift" card is clear and calm (date, start/end with a timeline glyph, duration, location,
  position). "Needs you" with a count is a strong pattern.
- **Issues:** "Schedule updated — review required" appears twice with no detail (which week, which location); the
  em dash reads as AI-generated copy. The week-not-published note is useful but sits between two cards without a clear
  owner. Shortcuts are cut off under the tab bar.
- **Opportunities:** countdown and "Clock in" when the shift is near (with Live Activity), coworkers on the same shift,
  directions to the location, add to Calendar, a Lock Screen widget for the next shift.

### Employee Time

- **Works well:** week pager, "Right now" status, hours with recorded breaks, "Fix waiting" chip, total hours and breaks
  in the header.
- **Issues:** rows are dense and repeat the location on every row; the Fix action is a small text link at the right
  edge (target size and discoverability); no pay estimate for the week.
- **Opportunities:** a week summary with estimated pay (where the company allows), day rows that collapse repeats,
  swipe or a clear button for "Fix this time".

### Cross-cutting

- Light mode only, Inter, teal and Phosphor icons are consistent and should stay (DESIGN.MD).
- The tab bar is the system `TabView` (MainTabs.swift:24) with Phosphor labels, so it already gets the iOS 26 floating
  bar. Adopting more of Liquid Glass (search tab, minimize on scroll, bottom accessory) is a styling decision against
  DESIGN.MD, not a rebuild.
- Accessibility audit on Team screens passed (labels, hit regions, Dynamic Type). VoiceOver on a device is untested.
