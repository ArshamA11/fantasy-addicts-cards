# Fantasy Addicts • FPL Team Card Generator (Vercel)

## Deploy in 2 minutes (100% Free, Zero Sleep)
1. Upload the 3 files inside `vercel_card_api/` (`package.json`, `vercel.json`, `api/team-card.js`) to a new GitHub repository (e.g. `fantasy-addicts-cards`).
2. Go to https://vercel.com -> Add New -> Project -> Import `fantasy-addicts-cards` -> Deploy.
3. Test your live endpoint in browser:
   `https://YOUR-PROJECT.vercel.app/api/team-card?id=1`
4. Put your Vercel URL in `CARD_API_URL` inside TeleBotHost commands:
   - `Live Hub -> /team` (from `telebothost_copy_paste/1_Live_Hub_team.js`)
   - `Live Hub -> /fpl` (from `telebothost_copy_paste/2_Live_Hub_fpl.js`)
   - `Live Hub -> /fpl_tab` (from `telebothost_copy_paste/3_Live_Hub_fpl_tab.js`)
