# NetiBharatam Opstra Live P&L

Copies the **Total P&L** that Opstra shows for an open paper-trade strategy to the matching NetiBharatam thread thumbnail. No screenshots, no AI, no typing.

## How it decides the thread
- Underlying on the Opstra page (NIFTY, BANKNIFTY, SENSEX) picks the category.
- The legs' expiry month (e.g. "25JAN2027 23500PE" → Jan) picks the open (Active) thread whose title names that month ("NIfty-January-OptionSelling"). If only one thread is open in that category, it is used.

## One-time setup
1. Mamayya: add a Worker secret `OPSTRA_SYNC_KEY` (any long random text) in Cloudflare → Worker → Settings → Variables and Secrets.
2. On the PC that runs Opstra: Chrome → `chrome://extensions` → Developer mode → Load unpacked → choose this `opstra-pnl-extension` folder.
3. Open the extension's **Options**, paste the same sync key, Save.

## Daily use: Portfolio page (recommended, one tab for every trade)
Open Opstra → **Portfolio** and leave that tab open. Every minute during market hours the extension reads **both REAL PORTFOLIO and PAPER PORTFOLIO** (from Opstra's own portfolio data, the same request as its REFRESH button, so you do not have to switch between them) and sends each **open** trade's P&L to its thread. If the same month's trade is open in both, the Real one is sent and the Paper one is skipped, so the two never overwrite each other. Custom Portfolio is not read. Closed (red dot) trades and the overall "Portfolio P&L" are never sent. The month comes from the strategy name, so keep the month in it ("Nifty-January", "Nifty-Feb"). A **Send all P&L to NetiBharatam** button at the bottom-left sends everything once at any time.

If Opstra logs out, a red notice and a LOG badge appear; after you log in, the tab goes back to Portfolio by itself (in market hours) and carries on.

If the Portfolio page comes up blank (Opstra does that when the page is reloaded), the extension goes to Home and clicks Portfolio by itself.

## Daily use: one strategy page
Open the strategy in Opstra (Builder → your saved strategy, e.g. "Nifty-January") and leave that tab open in Chrome during market hours (Mon–Fri 9:15 AM–3:35 PM IST).

Opstra's strategy page does not refresh its prices by itself, so the extension reloads that tab once a minute, reads Total P&L and sends it only when it changed. It never reloads while you are clicking or typing in the tab (it waits until 3 minutes after your last action), so editing a strategy is safe. Options shows the last result.

## Send now
On an open strategy page a **Send P&L to NetiBharatam** button sits at the bottom-left. It sends the current Total PNL once, at any time of day, and shows which thread it went to (or why it was not sent). Note that outside market hours Opstra's prices are the last close.

## Sleep, wake and login
- After the laptop wakes up, the next reload runs straight away and updates continue.
- If Opstra's login has expired, a red notice appears on the Opstra page and the extension icon shows **LOG**. Log in and open the strategy again; updates resume automatically.
- Closing the lid for a few minutes does not need a new login as long as Opstra's own login is still valid.
- Opstra allows one login at a time. Run the extension on the computer that keeps Opstra open; if that computer is logged out because you signed in elsewhere, it shows the notice until you log in there again.

## Two computers taking turns
Install the extension on each computer and paste the **same** sync key in both. Whoever is logged in to Opstra with the strategy open sends the value; a logged-out computer never sends anything. If both happen to be open, they send the same Opstra number and the site only writes it once.
