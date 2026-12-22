# NetiBharatam Opstra Live P&L

Copies the **Total P&L** that Opstra shows for an open paper-trade strategy to the matching NetiBharatam thread thumbnail. No screenshots, no AI, no typing.

## How it decides the thread
- Underlying on the Opstra page (NIFTY, BANKNIFTY, SENSEX) picks the category.
- The legs' expiry month (e.g. "25th Jan 23500 PE" → Jan) picks the open (Active) thread whose title names that month ("NIfty-January-OptionSelling"). If only one thread is open in that category, it is used.

## One-time setup
1. Mamayya: add a Worker secret `OPSTRA_SYNC_KEY` (any long random text) in Cloudflare → Worker → Settings → Variables and Secrets.
2. On the PC that runs Opstra: Chrome → `chrome://extensions` → Developer mode → Load unpacked → choose this `opstra-pnl-extension` folder.
3. Open the extension's **Options**, paste the same sync key, Save.

## Daily use
Keep the Opstra strategy page open in Chrome during market hours (Mon–Fri 9:15 AM–3:35 PM IST). Every minute the extension reads Total P&L and sends it only when it changed. Options shows the last result.

## Sleep, wake and login
- After the laptop wakes up, or if Opstra's numbers stop changing for 15 minutes in market hours, the Opstra tab reloads itself (at most once every 15 minutes).
- If Opstra's login has expired, a red notice appears on the Opstra page and the extension icon shows **LOG**. Log in and open the strategy again; updates resume automatically.
- Closing the lid for a few minutes does not need a new login as long as Opstra's own login is still valid.
