# The Block: Buyer Auction Prototype

A buyer-side vehicle auction web app built for OPENLANE's coding challenge. A buyer can browse and search 200 vehicles, open a detailed listing, and place bids or use Buy Now, on desktop or on a phone.

The original challenge brief is in [CHALLENGE.md](CHALLENGE.md).

## How to Run

You need **Node.js 22.12 or newer** (any current LTS works).

```bash
git clone <this repo>
cd the-block
npm install
npm run dev
```

Then open http://localhost:5173.

Other scripts:

| Command | What it does |
|---|---|
| `npm test` | Runs the unit and component tests once (Vitest) |
| `npm run build` | Type-checks and builds for production into `dist/` |
| `npm run preview` | Serves the production build locally |
| `npm run lint` | Runs ESLint |

There is no backend, no database and nothing to configure. Bids are saved in your browser's local storage.

**Demo tip:** the footer has a **Reset demo** button. It clears your bids and purchases and restarts all auction times, so you can run through the demo again from a clean state.

## Time Spent

About 3.5 hours, in one evening. That fit because I used AI agents to do most of the building (see [How I Used AI](#how-i-used-ai)):

- about 45 minutes writing the spec and build plan (data facts, product rules, screens, milestones)
- about 2.5 hours building in six milestones, each one reviewed and committed before the next
- about 20 minutes on this README

## Assumptions and Scope

**Included**

- Inventory with search, filters, sort and pagination, all kept in the URL
- Vehicle detail with a photo gallery, specs, condition, damage notes, title warnings and seller info
- Bidding with validation, a confirm step, Buy Now, your bid history and your standing on each lot
- Desktop and phone layouts
- Accessibility basics: keyboard use, focus handling, screen-reader labels, colour contrast, reduced motion

**Assumed**

- Prices are in CAD and odometers in km, since the data is Canadian.
- The `auction_start` values are synthetic and already in the past, so I shift them all by one offset to land around "now" (see Notable Decisions).
- Each auction runs 72 hours from its start.
- There is one buyer, you. No accounts or login.

**Skipped on purpose**

- **Other bidders / outbid simulation.** Nobody else bids, so once you are the high bidder you stay there. A fake rival would have made the bid flow less predictable to demo and harder to trust, so I cut it.
- **A "My Bids" page and favourites.** Your bids show on the cards ("Your bid", "Purchased") and on each listing, which covers the demo. A single page for all your bids, with favourites, is first on my "more time" list.
- **Backend, auth, payments, seller tools.** The challenge says these aren't needed.
- **Loading states.** The data is bundled with the app, so there's nothing to wait for.

## Stack

- **Frontend:** React 18, TypeScript (strict), Vite, React Router 7, plain CSS with design tokens (CSS variables)
- **Backend:** none (frontend only)
- **Database:** none. Bids and the auction time anchor are kept in `localStorage` behind a small storage module, so it could be swapped for an API later.
- **Testing:** Vitest and React Testing Library

I picked React and TypeScript because it's what I know best, so I could spend the time on product decisions instead of on the framework. I kept dependencies to React, React Router and the test tools.

## What I Built

### Inventory (`/`)

**Finding a vehicle**

- **Search** matches every word you type against make, model, trim, VIN, lot, dealership and city (so "ford toronto" finds Fords in Toronto). It isn't case sensitive.
- **Opens on live auctions.** The inventory starts filtered to Live, because that's what a buyer comes to bid on. Untick Live (or tick Upcoming or Ended) to see the rest. The default Live tick isn't counted as an active filter.
- **Filters:** auction status (live, upcoming, ended), price range, minimum condition grade, has Buy Now, body style, title status, make and province.
  - Each filter group collapses. Auction status and Price start open, the rest start closed, so the panel opens short.
  - A group with an active filter always starts open and shows a count in its header ("Make (2)"), so a filter you set is never hidden. Auction status starts open, so the default Live tick is always in view when the panel is.
  - "Clear all" in the panel resets the filters to the default (Live) but keeps your search.
- **Sort:** ending soonest (default), newest model year, price low to high, price high to low, lowest km, best condition. Ending soonest lists live lots first by end time, then upcoming lots by start time, then ended lots.
- **Pagination:** 24 per page by default, with 12 and 48 offered. Changing page scrolls to the top of the results and moves keyboard focus there. Phones get Previous, "Page 2 of 9" and Next instead of the numbered list.

**Everything is in the URL.** Search, filters, sort, page and page size are query parameters (`/?make=Toyota&status=upcoming&page=2`). The default Live view is a plain `/`, and every status is `/?status=all`. A refresh keeps your view, you can share a link to it, and "Back to results" from a vehicle returns you to the same filters and page. Changing a filter, the sort or the search goes back to page 1.

**Cards** show the photo, year, make, model and trim, lot, km, condition grade (colour-coded out of 5), a rebuilt or salvage warning, current or starting bid, bid count, reserve status, a live countdown chip, city and province, and the dealership. Once you've bid or bought, the card also shows "Your bid" or "Purchased".

**When nothing matches,** an empty state says so and offers "Clear filters", which resets everything except the sort and page size and goes back to Live. If the Live default is what hides the matches (say you typed the lot number of an ended car), the empty state says how many vehicles match in upcoming or ended auctions and offers "Search all auctions", which keeps your search.

**On a phone,** the filters open as a panel above the results with a sticky "Show N results" button that closes it and takes you to the results. **On desktop,** the filters are a sidebar you can hide ("Hide filters") to give the grid a fourth column, and that choice is remembered.

### Vehicle detail (`/vehicles/:id`)

- **Header:** year, make, model and trim, a live status chip ("Live · Ends in 5h 12m", "Starts in 1d 3h", "Ended"), lot, VIN, city and province. It sits above the photos so you know what you're looking at before you scroll.
- **Gallery:** main photo with thumbnails, previous and next buttons, and left and right arrow keys. It wraps around at the ends and shows "3 / 6".
- **Specs:** engine, transmission, drivetrain, fuel type, odometer, body style, exterior and interior colour.
- **Condition:** the grade with a plain-language line about what it means (for example "Normal wear; expect some cosmetic or minor mechanical items"), the condition report, and the damage notes as a list, or "No damage reported".
- **Title warning:** rebuilt and salvage titles get a callout that explains what the brand means ("An insurer declared this vehicle a total loss"), because a title brand affects value and insurability more than any grade does.
- **Seller:** dealership, city and province.
- **Back link:** "Back to results" restores your filters and page. A page opened from a shared link shows "Browse inventory" instead.
- An unknown vehicle id shows a "not found" page with a way back.

### Bidding

**The bid panel** is a sticky right column on desktop and follows the photos on a phone. It shows:

- the status and countdown
- the current bid (or starting bid if there are none) and the bid count
- reserve status: "Reserve met", "Reserve not met" or "No reserve", never the amount
- the minimum next bid and the increment
- three quick-bid buttons (the minimum, +1 increment, +2 increments)
- a "Your bid (CAD)" box that accepts "21500", "21,500" or "$21,500"
- Buy Now, when it's available
- your own bid history for that vehicle, newest first, with times

**Placing a bid**

1. Tap a quick bid, or type an amount and press Place bid.
2. If the amount is invalid, a message shows right under the box: below the minimum, cents, not a number, at or above the Buy Now price ("use Buy Now instead"), or more than 3x the minimum ("check the amount for an extra zero").
3. A confirm dialog names the amount, the vehicle and the lot: "Place bid of $12,750 CAD on 2022 Toyota Camry XSE, Lot B-0022?"
4. On Confirm, the bid is checked again against the current time and what's saved, then stored. The panel updates right away: new current bid, bid count +1, a green "You're the high bidder" banner, a new minimum, new quick bids and a new history row.

**Buy Now**

- Only shown while the auction is live and the current bid is below the Buy Now price. It has its own confirm ("Buy 2022 Toyota Camry XSE, Lot B-0022 now for $18,000 CAD? This ends the auction for you.").
- After buying, the panel says "You bought this vehicle for $X", bidding closes, and the status reads "Purchased".
- Upcoming lots show the Buy Now price as a read-only line ("available once bidding opens") so you can plan.
- If bids have already reached the Buy Now price (lot D-0042), the bid form is replaced with a note that Buy Now is the only way to win it.

**When the auction isn't live**

- Upcoming: "Bidding opens in …", no form.
- Ended: the final price, and if you were the high bidder, "You won this auction" or "Auction ended. Reserve not met; the seller may contact you".

**On a phone,** once you scroll past the bid panel a bottom bar appears ("Current bid $12,500 · Place a bid") that jumps back to it. It isn't shown on ended or purchased lots.

### Demo and safety nets

- **Reset demo** in the footer clears your bids and purchases and restarts the auction clock, after a confirm.
- **Auctions restarted notice:** when the 24-hour clock renews and that cleared earlier bids, a one-line notice says so.
- **Storage notice:** if the browser won't save data, a notice says bids will be lost on reload, and the bid panel says "Bids are saved for this session only" when it's running in memory.
- **Error page:** if a page fails to render, you see "Something went wrong" with a link back to the inventory, instead of a blank screen. Moving to another page clears it.
- **Accessibility:** a "Skip to main content" link, keyboard focus outlines on every control, a result count that screen readers announce when filters change, labelled controls, one heading structure per page, described gallery photos, 44px tap targets on phones, colour pairs checked against WCAG AA, and no smooth scrolling or animation when reduced motion is on.

## Architecture

The app is a single-page React app with three routes (`/`, `/vehicles/:id` and a not-found page). The code is split so the rules don't depend on React:

```
data/vehicles.json  ->  src/data        read once, typed as Vehicle, never changed
                        src/types       the Vehicle type and its allowed values
                        src/lib         business rules as pure functions (no React)
                        src/hooks       one shared auction clock
                        src/components  screen pieces, grouped by feature
                        src/pages       put the pieces together for each route
```

Pages use components, hooks and `src/lib`; components use hooks and `src/lib`; nothing in `src/lib` imports React.

**Data.** `src/data/vehicles.ts` imports `data/vehicles.json` once and types it as `Vehicle`. The JSON is never modified. A test checks every vehicle's values against the allowed lists in the type (title status, body style and so on), so the cast is backed by a check.

**The clock.** `AuctionClockProvider` (`src/hooks/useAuctionClock.tsx`) runs once per page load:

1. It reads the saved time anchor, or creates one: the offset that shifts the latest `auction_start` to 24.5 hours from now.
2. It renews the anchor after 24 hours, clearing old bids, and remembers whether that happened so the notice can show.
3. It ticks `now` every second.

Every countdown, status chip, filter and sort reads this one clock, so they all agree. On the detail page, the pieces that need the time (the header chip, the bid panel) read it themselves, so the rest of the page doesn't re-render every second. On the inventory page the list is rebuilt each tick, but the cards are memoized and skip re-rendering (below).

**Derived state, never mutated.** The vehicle data is read-only. What the buyer sees is derived from it plus their saved bids:

- `deriveAuctionState(vehicle, myBids)`: current bid (the higher of the data's bid and yours), bid count, and whether you bought it.
- `buyerStanding(...)`: none, high bidder, won, ended with reserve not met, or purchased.
- `getAuctionTiming(vehicle, offset, now)`: shifted start, end and status.

**Inventory pipeline.** On the inventory page the data flows one way:

```
URL query -> parseFilters -> buildRows (vehicle + timing + state)
          -> filterVehicles -> sortVehicles -> paginate -> cards
```

Each vehicle's state object stays the same between clock ticks, so the memoized cards skip re-rendering and only their status chips update.

**Bid flow.**

```
BidPanel -> parseBidInput -> validateBid -> ConfirmDialog
         -> on Confirm: re-read time, saved bids and the anchor -> validate again
         -> addBid -> re-read saved bids -> panel and header update
```

**Storage.** `src/lib/storage.ts` wraps `localStorage` in a small key-value interface (`getItem`, `setItem`, `removeItem`).

- If `localStorage` isn't available, it uses an in-memory store and reports that it isn't persistent.
- It never throws. Writes return `true` or `false`, and the UI shows a message when a write fails.
- Keys are prefixed `theblock:v1:`. It stores three things: the time anchor (`{ offsetMs, createdAt }`), your bids (`{ vehicleId, amount, placedAt, kind }`, where kind is `bid` or `buy_now`), and whether the desktop filter sidebar is hidden.
- Anything stored that doesn't match the expected shape is ignored, so bad data can't crash the page.

Because the rest of the app only calls these functions, swapping `localStorage` for an API would mean changing this one module.

**Components** are grouped by feature: `layout/`, `inventory/`, `vehicle/` and `bidding/`, plus `ui/` for small pieces they share (status and grade chips, the confirm dialog). Feature folders use shared code (`ui/`, `src/hooks`, `src/lib`, `src/types`), never each other. Each component keeps its CSS file beside it.

## Notable Decisions

These are the ones I think matter most, with what I considered instead. The full list, with the smaller calls, is in [DECISIONS.md](DECISIONS.md).

0. **Build it with AI, and spend my time on judgment.**
   - **Why:** once the spec was written it was clear the problem was too complex to build well by hand in 3-4 hours. So I ran the build as an orchestration job: AI agents wrote and reviewed the code one milestone at a time, and I made the product calls, reviewed each milestone and made every commit. The details are in [How I Used AI](#how-i-used-ai).
   - **Instead I considered:** hand-building a much smaller version (browse, a detail page and a basic bid button) to stay inside the time box.

1. **Auction times are shifted to "now" with one saved offset.**
   - **Why:** the data's dates are all in the past, and the brief allows normalizing them. One offset keeps the real gaps between auctions, so you get a realistic mix of live, upcoming and ended lots. The latest start lands 24.5 hours out; since the data starts on the hour, nothing starts or ends within 30 minutes of when you open the app.
   - **Instead I considered:** using the dates as-is (everything would be ended) or random times each load (lots would jump around on refresh).

2. **The saved offset renews after 24 hours, and renewing clears your bids.**
   - **Why:** a permanent offset would mean every auction has ended a few days later, which breaks a demo later in the week. Clearing bids on renewal avoids bids sitting on auctions that have restarted, and a notice tells you it happened. Reset demo does the same on demand.
   - **Instead I considered:** a permanent offset (stale demo) or keeping bids across renewals (bids attached to restarted auctions).

3. **Tiered bid increments.**
   - **Why:** $100 under $5,000, $250 under $20,000, $500 under $50,000, $1,000 above. That's how real auctions work, and it keeps the number of clicks sensible on both a $6,000 Kia and a $60,000 truck.
   - **Instead I considered:** a flat $100 (far too many steps on expensive vehicles) or a percentage (odd amounts like $12,437).

4. **The reserve amount is never shown.**
   - **Why:** buyers see "Reserve met", "Reserve not met" or "No reserve". That's how real auctions work and it keeps the seller's number private. No function returns the reserve for display, and a test checks that it never appears in the bid panel or on a card.
   - **Instead I considered:** a hint of how close the bid is to the reserve ("almost there"), but even a rough hint lets a buyer work the number out.

5. **A typo guard based on the minimum bid, not the reserve.**
   - **Why:** a bid more than 3x the minimum next bid is rejected as a likely extra zero. It works for every vehicle, and the message can't give away the reserve.
   - **Instead I considered:** 3x the reserve (the spec's first idea, but 60 vehicles have no reserve and the message would hint at the hidden amount) or a fixed $10,000 cap (too loose on cheap cars, too tight on expensive ones).

6. **Bids at or above the Buy Now price are blocked.**
   - **Why:** you get a hint to use Buy Now instead, so you never bid more than you could pay outright. Quick-bid buttons skip those amounts too.
   - **Instead I considered:** allowing it (you'd overpay, and Buy Now would then disappear).

7. **Confirm first, then check again on Confirm.**
   - **Why:** money is involved, so every bid and Buy Now has a confirm step that names the amount, vehicle and lot. The auction can end, or another tab can bid or buy, while the dialog is open, so Confirm re-checks against the current time and what's saved. If something changed, it refuses with the reason and saves nothing.
   - **Instead I considered:** saving straight away and undoing on a conflict (a confusing flicker for the buyer).

8. **Buy Now is saved in the same list as bids, with a `kind`.**
   - **Why:** one list means one place to read your history and standing from. `kind` is optional and missing means "bid", so bids saved before Buy Now existed still read correctly.
   - **Instead I considered:** a separate purchases list (two sources of truth to keep in sync).

9. **No outbid simulation.**
   - **Why:** it was optional, and a fake bidder that randomly beats you makes the bid flow harder to demo and harder to trust. Without other bidders, "You're the high bidder" is always true after you bid, and I'd rather it be true than simulated. It's the first thing I'd add with a backend.
    - **Instead I considered:** a seeded, clearly labelled rival bidder that outbids on a fixed schedule.

10. **Business rules live in pure functions in `src/lib/`.**
    - **Why:** increments, validation, reserve status, Buy Now, standing, timing, filtering and pagination are plain functions with unit tests. Components call them and stay thin. The rules are easy to test without a browser, and easy to read in one place.
    - **Instead I considered:** keeping the logic in hooks and components (quicker to write, harder to test and explain).

11. **Inventory state lives in the URL, updated with `replace`.**
    - **Why:** a refresh keeps your view, links can be shared, and Back to results works. `replace` means typing in the search doesn't add a history entry per keystroke. Values the panel can't show (a misspelled make, an unknown grade) are dropped, so the URL never holds a filter you can't see or clear.
    - **Instead I considered:** React state only (lost on refresh, can't share) or pushing a history entry per change (the Back button becomes useless).

12. **The inventory opens on live auctions.**
    - **Why:** buyers come to bid on what is open now, and about 90 of the 200 lots are live at any time, so the first page is all things you can act on. Upcoming and ended lots are one click away. The default stays out of the URL, so `/` means Live and `?status=all` means everything.
    - **Instead I considered:** showing every status sorted with live first (that's what "Ending soonest" already does), but ended lots still fill the later pages and make the count feel bigger than what you can actually bid on.

13. **Pagination with 12, 24 or 48 per page.**
    - **Why:** the grid shows 1 to 4 cards per row depending on the screen and whether the sidebar is hidden. These sizes divide by all of them, so every row is full.
    - **Instead I considered:** infinite scroll (harder to get back to your place, and the footer with Reset demo becomes unreachable).

14. **`localStorage` behind one module, with an in-memory fallback.**
    - **Why:** the data is a few kilobytes, so `localStorage` is enough, and wrapping it means one place to change for a real API. If the browser blocks storage, the app still works for the session and tells you.
    - **Instead I considered:** IndexedDB (async and more code for no benefit at this size) or `sessionStorage` (bids would vanish when you open a new tab).

15. **Plain CSS with design tokens, no UI kit.**
    - **Why:** colours, spacing and type sizes are CSS variables in `src/index.css`, and each component has its own CSS file. It keeps dependencies at zero for styling, and every style is something I can explain.
    - **Instead I considered:** Tailwind or a component library (faster to start, but another layer to justify in a small app).

16. **A small custom confirm dialog instead of the native `<dialog>`.**
    - **Why:** the test environment (jsdom) doesn't support `<dialog>`'s `showModal`, so the confirm flow couldn't be tested. The custom one traps Tab, closes on Escape, starts focus on the dialog so a stray Enter can't confirm, and returns focus to the button that opened it (or to the bid panel if that button is gone).
    - **Instead I considered:** the native `<dialog>` (less code and built-in focus handling, but its main path couldn't be tested here).

## Testing

`npm test` runs **305 tests** across 14 files, with Vitest and React Testing Library in jsdom.

**Rules (`src/lib/*.test.ts`)**

- **Bidding:**
  - increments at every tier boundary
  - minimum next bid
  - quick bids, including that every quick bid on all 200 vehicles passes validation
  - every validation error and the order they're checked in
  - typed-amount parsing ("21,500" and "$21,500" accepted; "1e5", "21k" and "abc" read as not a number; "21500.50" kept as cents so validation can reject it), and validation rejecting negative, zero and infinite amounts
  - reserve status, Buy Now eligibility, price labels
- **Time:**
  - the offset and the 24.5-hour lead
  - the exact start and end of an auction
  - the 72-hour length and the 24-hour renewal clearing bids
  - the same results in other time zones
- **Inventory:**
  - search, every filter, every sort and its tie-break
  - URL parsing and writing, including bad values being dropped and the Live default (`/` vs `?status=all`)
  - buyer standing for every case
  - derived state with Buy Now records and older records without a `kind`
- **Pagination:** page clamping, the "Showing 25–48 of 200" numbers, page-number lists with ellipses.
- **Storage:**
  - blocked or full storage
  - unreadable saved data
  - records with bad dates or unknown kinds being ignored
  - the in-memory fallback
- **Data:** all 200 vehicles have unique ids and lots, and only allowed values.

**Screens (`*.test.tsx`).** These drive the pages the way a user would, clicking and typing with Testing Library's `user-event`:

- **Inventory:**
  - search, filters, both clear buttons
  - sort, paging, page size
  - the URL updating
  - the mobile "Show N results" button
  - collapsible groups, the desktop sidebar toggle
  - the empty state
  - that the reserve amount never appears on any card
- **Detail:**
  - gallery keys and buttons
  - the back link restoring filters and page
  - unknown ids
- **Bidding:**
  - a quick bid and a typed bid through the confirm dialog
  - Cancel and Escape saving nothing
  - the inline errors (not a number, below the minimum, cents, at or above Buy Now); the 3x typo guard and the "greater than $0" message are covered in the unit tests
  - Buy Now
  - the standing banners
  - your history
  - upcoming and ended lots
  - lot D-0042's Buy-Now-only state
  - a save failing
  - an auction ending while the dialog is open
  - another tab buying or bidding first
  - where keyboard focus lands after every dialog
- **App:**
  - the skip link
  - the restart and storage notices
  - Reset demo (confirm, cancel, failure)
  - the error page, including that it clears when you navigate and that Reset demo still works under it

**How time and storage are controlled in tests.** Tests use real vehicles from the data, not made-up fixtures.

- To make a vehicle live, upcoming or ended, a test saves a time anchor that puts that vehicle where it needs to be (helpers like `liveFor` and `endedAgo`).
- "Auction ends while the dialog is open" uses Vitest's fake timers for the clock only.
- Storage failures are simulated by making `localStorage.setItem` throw.

**Checking the tests themselves.** During the reviews, the reviewer agents deliberately broke the code in small ways (removing the re-check on Confirm, dropping the page reset on a filter change, and so on) to make sure a test failed each time. When one didn't, the missing test was added before I committed.

**In a real browser.** From the inventory milestone on, each milestone was checked in Edge at phone width (390px, touch on) and desktop width:

- no sideways scrolling
- 44px tap targets and a 16px bid input (so iPhones don't zoom)
- the full bid flow, the filter panel, the mobile bid bar and pagination
- no console errors

**Not covered:** there are no end-to-end browser tests and I haven't done a full screen-reader run, both of which are on the "more time" list.

`npm run build` (strict TypeScript) and `npm run lint` are clean too.

## How I Used AI

I used AI heavily, and on purpose. It was a decision I made up front, not something I fell back on.

When I wrote out the spec, it was clear the problem was too big to solve well by hand in 3-4 hours. A buyer auction that feels real needs a lot of moving parts at once: search and filters kept in the URL, auction times that make sense relative to "now", a bid flow with validation, a confirm step and Buy Now, layouts for both phone and desktop, accessibility, and tests for the rules that handle money. I could have cut most of that to fit the time box. Instead, I decided the better use of the time was to use AI to build it, and to spend my own time on the parts that need judgment: the spec, the product decisions, reviewing the work and checking it in the browser.

So I treated it as an orchestration job: I acted as the lead, and AI agents did most of the typing.

How it worked:

1. **I wrote the spec first.** Before any code, I wrote out the data facts, the product rules (increments, reserve handling, Buy Now, time normalization), the screens and a six-milestone build plan.
2. **One milestone at a time.** For each milestone, Claude Code (in VS Code) turned the spec into written orders: scope, files, acceptance criteria and the exact checks to run. A builder agent wrote the code and tests against those orders.
3. **A second agent tried to break it.** On the logic-heavy milestones (the rules and bidding), a separate reviewer agent re-ran the tests and deliberately broke the code in small ways to see if the tests noticed. That found real gaps, and they were fixed before I committed.
4. **A review before every commit.** Several reviewer agents looked at each staged change from different angles (correctness, failure handling, test coverage, and a "blind" read that had to describe the change without being told what it was for). A last agent checked their findings against the code.
5. **I made the product calls.** Whenever something was a judgment call, it came to me: the 3x typo guard based on the minimum bid instead of the reserve, blocking bids at or above Buy Now, "No reserve" wording, what happens when the 24-hour clock renews, pagination sizes, opening on live auctions, folder structure. I reviewed each milestone, checked it in the browser and made every commit myself.

A few things this process caught that I would likely have missed in a rush:

- a typo-guard message that could have hinted at the hidden reserve
- the search box dropping keystrokes (a React Router transition setting)
- a bid that could still be saved up to a second after an auction ended
- a Buy Now confirm that didn't name the vehicle

What I would refine myself: the bid panel is the biggest component and could be split further, and some of the test setup for time (the helpers that pin an auction to live, upcoming or ended) could be simpler.

## What I'd Do With More Time

- **A real backend.** An API that owns the clock and the bids, with live updates (websockets) so other buyers' bids show up and you can actually be outbid.
- **A "My Bids" page with favourites.** One place to see every auction you've bid on and where you stand (high bidder, won, reserve not met, purchased), plus a way to favourite vehicles so you can come back to them later. Today your bids only show on each card and listing.
- **Advanced search.** Let the buyer choose what the search box looks in (for example only VIN, only lot number, or only dealership) instead of always searching every field. That would make exact lookups like a VIN or lot faster and avoid surprise matches, like "ford" also finding a car sold by "Parkway Ford".
- **Outbid notifications,** once there are other bidders.
- **End-to-end tests** in a real browser (Playwright) on phone and desktop sizes, including keyboard-only and screen-reader runs.
- **French.** The data is Canadian, so en-CA and fr-CA support would matter for real buyers.
- **Real photos** and a full-screen gallery with swipe.
- **Proxy (max) bidding,** where you set your top price and the system bids for you up to it.

## Project Structure

```
src/
  lib/          business rules as pure functions, with unit tests
  components/
    layout/     footer, notices, Reset demo, error boundary
    inventory/  vehicle card, filters, sort, pagination, empty state
    vehicle/    gallery, specs, condition, seller
    bidding/    bid panel, mobile bid bar
    ui/         small shared pieces (status and grade chips, confirm dialog)
  pages/        inventory, vehicle detail, not found
  hooks/        the shared auction clock
  data/         loads and types data/vehicles.json (unchanged)
  types/        the Vehicle type and its allowed values
```

If you have any questions about a decision, I'm happy to walk through it.
