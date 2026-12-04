# Acceptance checklist

The acceptance matrix from the task plan (page 33): the nine cases spec item 14 requires,
then the cases from other spec items that graders also look for, then the admin and
campus-map checks from tasks #15 and #16. Each case lists repeatable steps, the expected
result, what we observed locally, and a separate column for the live site.

**Local run:** 2026-12-04, `feat/admin-map` on top of `main` at `37af344`, Node 22,
MySQL 8.0.46, Chromium (Playwright) at desktop width and iPhone 13 width (390 px).
**Live run:** 2026-12-04 on the Railway site. Cases 1 to 9 are shown passing in the demo video.

## Before you start

1. Reset the data so the relative report times are fresh: `npm run db:init -- seed`.
   Seeded report times are relative to the moment the seed runs, so reseed right before a run.
2. Test accounts (from `db/seed.sql`): `admin / admin278` (administrator),
   `sara / sara278`, `omar / omar278`, `lina / lina278`, `karim / karim278`.
3. Direct requests: use the browser dev tools (Network tab, "Copy as fetch") or `curl`
   with the `sessionId` cookie of a signed-in browser.
4. A case that changes data (votes, reports, moderation) should start from a fresh seed
   or use a different resource than earlier cases.

## Summary

| # | Case | Task | Owner | Local | Live |
|---|------|------|-------|-------|------|
| 1 | Invalid login | #10 | Ali | Pass | Shown in video |
| 2 | Unauthorized posting | #10, #6 | Ali | Pass | Shown in video |
| 3 | Invalid condition | #6 | Mohamad | Pass | Shown in video |
| 4 | Duplicate reporting | #6 | Mohamad | Pass | Shown in video |
| 5 | Self-voting rejection | #12 | Ahmed | Pass | Shown in video |
| 6 | Vote changes | #12 | Ahmed | Pass (API) | Shown in video |
| 7 | Report expiration | #7 | Mohamad | Pass | Shown in video |
| 8 | "Unknown" status | #7 | Mohamad | Pass | Shown in video |
| 9 | Correct recommendations | #14 | Ahmed | Pass (API) | Shown in video |
| 10 | Conflicting reports | #7 | Mohamad | Pass | Pending |
| 11 | Admin restriction | #15 | Attar | Pass | Pending |
| 12 | Report moderation | #15 | Attar | Pass | Pending |
| 13 | Search + filter | #11 | Ali | Pass (API) | Pending |
| 14 | Live dashboard | #13 | Ahmed | Pass | Pending |
| 15 | Mobile layout | #9 | Ali | Pass | Pending |
| 16 | Campus map | #16 | Attar | Pass | Pending |
| 17 | Admin creates and edits a resource | #15 | Attar | Pass | Pending |
| 18 | Admin input validation and duplicates | #15 | Attar | Pass | Pending |
| 19 | Deactivated resource disappears | #15 | Attar | Pass | Pending |
| 20 | Map keyboard access and phone width | #16 | Attar | Pass | Pending |
| 21 | Map colors follow reports | #16 | Attar | Pass | Pending |
| 22 | Buildings API counts | #16 | Attar | Pass | Pending |

Local failures: none. Local blocked: none. "Pass (API)" means the case was checked with
direct HTTP requests and its page was not driven in a browser during this run.

## Required by spec item 14

### 1. Invalid login
- **Steps:** Signed out, open `/login.html`. Enter `sara` with password `wrongpass1`. Submit.
- **Expected:** A generic error ("Invalid username or password"), no hint which part was wrong; no session is created.
- **Local:** Pass. `POST /api/auth/login` answered 401 `{"error":"Invalid username or password"}`; the response set no `sessionId` cookie.
- **Live:** Shown in the demo video.

### 2. Unauthorized posting
- **Steps:** Signed out, open `/resource.html?id=1`, choose "Quiet", press "Submit report". Then send `POST /api/resources/1/reports` with body `{"condition":"quiet"}` and no cookie.
- **Expected:** The page sends you to sign in; the API answers 401.
- **Local:** Pass. The page went to `/login.html?next=%2Fresource.html%3Fid%3D1`; the API answered 401 `{"error":"Sign in required"}`.
- **Live:** Shown in the demo video.

### 3. Invalid condition
- **Steps:** Signed in as `karim`, send `POST /api/resources/11/reports` (West Hall Cafeteria) with `{"condition":"working"}` (a printer condition). Count rows in `reports` before and after.
- **Expected:** 400 with a clear message; nothing stored.
- **Local:** Pass. 400 `{"error":"That condition does not apply to a cafeteria."}`; reports stayed at 18 rows.
- **Live:** Shown in the demo video.

### 4. Duplicate reporting
- **Steps:** Signed in as `karim`, submit "Quiet" on Fisk Study Corner (`/resource.html?id=4`), then submit again within 10 minutes.
- **Expected:** First report saved; the second is rejected with 409 and the wait time.
- **Local:** Pass. 201, then 409 "You already reported this resource in the last 10 minutes. Try again in 10 minutes." with `retryAfterSeconds: 600`.
- **Live:** Shown in the demo video.

### 5. Self-voting rejection
- **Steps:** Signed in as `sara`, open Jafet Main Reading Room (`/resource.html?id=1`) and press Confirm on sara's own "Quiet" report (report 1), or send `PUT /api/reports/1/vote` with `{"type":"confirm"}`.
- **Expected:** Rejected with 403; vote counts unchanged.
- **Local:** Pass. 403 `{"error":"You can't vote on your own report."}`; votes on report 1 stayed at 2.
- **Live:** Shown in the demo video.

### 6. Vote changes
- **Steps:** Signed in as `karim`, on Jafet Silent Study Floor (`/resource.html?id=2`) press Confirm on report 3, then press Dispute.
- **Expected:** Counts update at once; karim still has exactly one vote row on that report.
- **Local:** Pass (API). Confirm gave 1 confirm / 0 disputes, Dispute gave 0 / 1, and `votes` held one row for karim on report 3.
- **Live:** Shown in the demo video.

### 7. Report expiration
- **Steps:** Add a report backdated by 121 minutes (do not wait in real time):
  `INSERT INTO reports (user_id, resource_id, category, condition_code, created_at) VALUES (5, 7, 'Computer lab', 'full', UTC_TIMESTAMP(3) - INTERVAL 121 MINUTE);`
  Open Van Dyck Computer Lab (`/resource.html?id=7`).
- **Expected:** The report is in the history marked as expired, and it does not count: the status stays Unknown.
- **Local:** Pass. Status Unknown with 0 active reports; the 121-minute report and the seeded 130-minute report are listed in the history as expired.
- **Live:** Shown in the demo video.

### 8. "Unknown" status
- **Steps:** Open Fisk Snack Bar (`/resource.html?id=13`), whose only report is 150 minutes old.
- **Expected:** Shows Unknown, never treated as favorable.
- **Local:** Pass. Status Unknown, 0 active reports.
- **Live:** Shown in the demo video.

### 9. Correct recommendations
- **Steps:** Open `/recommend.html`, choose Study area, building Any, preference "Quiet". Submit.
- **Expected:** Quiet resources first, each with an explanation.
- **Local:** Pass (API). `GET /api/recommendations?category=Study%20area&building=Any&preference=quiet` ranked the Quiet resources first, then Moderate, then Crowded, each with an explanation such as "Quiet - 2 reports, newest 5 min ago, 2 confirmations".
- **Live:** Shown in the demo video.

## Also worth showing

### 10. Conflicting reports
- **Steps:** Open Jafet Main Reading Room (`/resource.html?id=1`): seeded with a 5-minute "Quiet" and an 80-minute "Crowded".
- **Expected:** Quiet wins.
- **Local:** Pass. Status Quiet (confidence 0.95), 2 active reports.
- **Live:** Pending.

### 11. Admin restriction
- **Steps:** Signed in as `sara`, send `POST /api/admin/resources` with `{"name":"Test","category":"Printer","building":"Jafet"}`. Repeat signed out. Also open `/admin.html` as `sara` and signed out.
- **Expected:** 403 for a regular user, 401 for a visitor; nothing is created. The page shows no admin tools.
- **Local:** Pass. 403 `{"error":"Admin access required"}` as sara and 401 signed out on all five admin routes (`GET /api/admin/reports`, `POST /api/admin/resources`, `PUT /api/admin/resources/1`, `PATCH /api/admin/resources/1/active`, `PATCH /api/admin/reports/1`), and nothing changed in the database. `/admin.html` showed "This page is for administrators only." to sara and sent a visitor to `/login.html?next=%2Fadmin.html`. The Admin menu link stays hidden for non-admins.
- **Live:** Pending.

### 12. Report moderation
- **Steps:** Signed in as `admin`, open `/admin.html`. In "Recent reports", find West Hall Cafeteria "Long wait" ("The queue reaches the door.") and press Hide. In another window, open West Hall Cafeteria (`/resource.html?id=11`). Then press Unhide and reload it.
- **Expected:** The report disappears from the public history and stops counting; unhiding restores it.
- **Local:** Pass. Status went Long wait → Short wait after Hide, and back to Long wait after Unhide. The report left the public history while hidden and stayed listed (marked Hidden) for the admin.
- **Live:** Pending.

### 13. Search + filter
- **Steps:** Open `/`, type "library" in Search, then choose Study area.
- **Expected:** The list narrows.
- **Local:** Pass (API). `GET /api/resources?q=library&category=Study%20area` returned only Jafet Main Reading Room.
- **Live:** Pending.

### 14. Live dashboard
- **Steps:** Open `/dashboard.html` and note "Active reports". In a second tab, signed in as `karim`, submit a report on Fisk Study Corner. Return to the dashboard without reloading.
- **Expected:** Numbers change without a full reload.
- **Local:** Pass. Active reports went 14 → 15 about 30 ms after the report, with no page reload.
- **Live:** Pending.

### 15. Mobile layout
- **Steps:** Open `/` at phone width (390 px). Press Menu.
- **Expected:** One column of cards; the menu opens.
- **Local:** Pass. One 358 px column, no sideways scrolling, and Menu toggles `aria-expanded` to true. `/admin.html` and `/map.html` also fit 390 px with no sideways scrolling.
- **Live:** Pending.

### 16. Campus map
- **Steps:** Open `/map.html` and click West Hall.
- **Expected:** The directory lists only that building's resources.
- **Local:** Pass. West Hall opened `/?building=West%20Hall`: the Building filter showed West Hall and both cards were West Hall resources. Van Dyck opened `/?building=Van%20Dyck` with its 2 resources. The directory rewrites the address bar to `?building=West+Hall`; both spellings mean the same filter.
- **Live:** Pending.

## Admin and campus map (#15, #16)

### 17. Admin creates and edits a resource
- **Steps:** As `admin` on `/admin.html`, fill Name "Jafet Group Room", Study area, Jafet, Capacity 8, a description and features. Press Add resource. Press Edit on its row, change the name to "Jafet Group Room B" and capacity to 10, press Save changes.
- **Expected:** The resource appears in the table and the directory; the edit is saved.
- **Local:** Pass. "Added “Jafet Group Room” in Jafet." then "Saved “Jafet Group Room B” in Jafet."; the API test also confirmed every field in the database row.
- **Live:** Pending.

### 18. Admin input validation and duplicates
- **Steps:** On `/admin.html`, try Name "ab"; then add a resource with the same name and building as an existing one. With direct requests, also try a category that is not one of the four, an unknown building, a description over 300 characters, features over 200, capacity −1, 2.5 or 70000, and an empty body.
- **Expected:** 400 with a clear message for bad input, 409 for duplicates; nothing stored.
- **Local:** Pass. "Invalid name (3 to 60 characters)" and "A resource with this name already exists in that building" on the page; every invalid case answered 400 and the resource count did not change; a case-only variant of an existing name also answered 409. A building typed as "van dyck" is saved with the canonical spelling "Van Dyck". Changing the category of a resource that already has reports answers 409.
- **Live:** Pending.

### 19. Deactivated resource disappears
- **Steps:** As `admin`, press Deactivate on "Jafet Group Room B". In a signed-out window, open `/?building=Jafet`. Then open `/resource.html?id=<its id>`.
- **Expected:** It is gone from the directory and its details page for visitors and regular users; admins still see it marked Inactive and can Activate it.
- **Local:** Pass. The visitor's Jafet list showed only the three seeded Jafet resources; regular users get the same list, the details request answers 404, and the building's map count drops by one. Activate brings it back.
- **Live:** Pending.

### 20. Map keyboard access and phone width
- **Steps:** Open `/map.html`, press Tab until the map. Keep pressing Tab, then press Enter on West Hall. Repeat at 390 px width.
- **Expected:** Each of the five buildings gets focus in turn with a visible outline and a spoken name; Enter opens the filtered directory; the map scales to the screen.
- **Local:** Pass. Tab order Bechtel → Jafet → Van Dyck → Fisk → West Hall with a thick focus outline; each building's accessible name gives its status mix, e.g. "West Hall: mostly unfavorable. 2 active resources: 0 favorable, 0 neutral, 2 unfavorable, 0 unknown. Opens the directory for this building." Links are `/?building=Bechtel`, `Jafet`, `Van%20Dyck`, `Fisk`, `West%20Hall`. At 390 px the page has no sideways scrolling.
- **Live:** Pending.

### 21. Map colors follow reports
- **Steps:** Open `/map.html` and note Fisk's color (Mixed or neutral after a fresh seed). In another tab, signed in as `karim`, report "Short wait" on Fisk Snack Bar (`/resource.html?id=13`). Return to the map without reloading. Then, as admin, hide West Hall Cafeteria's "Long wait" report.
- **Expected:** Fisk's color changes; West Hall's color changes after moderation; no reload needed.
- **Local:** Pass. Fisk went neutral → favorable and West Hall went unfavorable → neutral, each without reloading the map (the page also refreshes every 30 seconds and when the tab becomes visible).
- **Live:** Pending.

### 22. Buildings API counts
- **Steps:** Open `/api/buildings`.
- **Expected:** All seven buildings in the database, including Nicely and College Hall with zero counts; for each building, favorable + neutral + unfavorable + unknown = active resources; neutral and Unknown are counted separately.
- **Local:** Pass. Seven buildings; Nicely and College Hall all zero; Fisk shows 1 neutral (printer "Low paper/toner") and 2 unknown; counts match the active resources per building.
- **Live:** Pending.

## Automated checks

`npm test` (needs MySQL settings in `.env`) runs these suites. Local result: 21 passed, 0 failed.

- `checks/mysql.test.js`: accounts, sessions, directory filters, production cookies (Ali).
- `checks/admin-map.test.js`: admin routes, validation, moderation, deactivation, buildings API (cases 11, 12, 17–19, 21, 22).
- `tests/estimate-test.js`: freshness, conflicts and expiry (Mohamad).
- `tests/recommend-test.js`: recommendation ranking (Ahmed).
