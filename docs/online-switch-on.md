# Switching on online 1v1 (about 10 minutes, free)

Online friend battles are built and tested. They only need a server, and that server runs on Cloudflare's free plan. Until it's switched on, the game says **"Online not switched on yet"** on the 1v1 Friends screen.

You only do this once. Steps 1–4 are on cloudflare.com, step 5 is on github.com, and both work in a phone or Chromebook browser.

## 1. Make a free Cloudflare account

Go to **dash.cloudflare.com/sign-up**, sign up and confirm your email. You don't need a credit card or a website/domain.

## 2. Pick your free web address (workers.dev)

1. In the Cloudflare dashboard, open **Compute (Workers) → Workers & Pages** in the left menu. The menu name can vary a little.
2. If it asks you to choose a **workers.dev subdomain**, type any name, for example `chaosclash-yourname`, and confirm.

The server's address will be `https://chaos-clash-relay.<that name>.workers.dev`.

## 3. Copy your Account ID

Still on the Workers & Pages page, find **Account ID** on the right-hand side and copy it. It also appears in the browser address: `dash.cloudflare.com/<ACCOUNT_ID>/...`.

## 4. Make an API token (the key GitHub uses to deploy)

1. Click the person icon at the top right, then **My Profile → API Tokens → Create Token**.
2. Next to **Edit Cloudflare Workers**, click **Use template**.
3. Under **Account Resources**, choose *Include → (your account)*. Under **Zone Resources**, choose *All zones*.
4. Click **Continue to summary**, then **Create Token**, and **copy the token**. Cloudflare only shows it once.

## 5. Give both to GitHub

1. Open **github.com/gsz9dypv4f-ship-it/Games → Settings → Secrets and variables → Actions**.
2. Click **New repository secret** and add:
   - Name `CLOUDFLARE_API_TOKEN`, value: the token from step 4
3. Click **New repository secret** again and add:
   - Name `CLOUDFLARE_ACCOUNT_ID`, value: the Account ID from step 3
4. Go to the **Actions** tab, choose **Test and deploy to GitHub Pages**, click **Run workflow**, keep **main**, and press **Run workflow**. Any future push to main does the same.

## What then happens by itself (about 15 minutes)

1. **checks** and **browser tests (full 1/4 … 4/4)**: all the usual checks run, in parallel, as on every update to main.
2. **relay**: sees the two secrets, deploys the online server (the Worker `chaos-clash-relay` with its Durable Objects), finds its `workers.dev` address, and checks that it answers.
3. **deploy**: builds the game with that address inside it and publishes it to GitHub Pages as usual.

**How to tell it worked:** the **relay** job is green and prints `Relay: https://chaos-clash-relay....workers.dev`. In the game, **Friends → 1v1 Friends** no longer says "Online not switched on yet": **Create room** gives you a code, and your friend types it under **Join room** (or opens the invite link).

**To switch it off again:** delete the two secrets. The next deploy builds the game without the address. You can also delete the `chaos-clash-relay` Worker in the Cloudflare dashboard.

## If something goes wrong

| What you see | What to do |
|---|---|
| The relay job says *"could not find the Worker's address"* or mentions a *workers.dev subdomain* | Do step 2 (pick the subdomain), then run the workflow again. |
| The relay job says *Authentication error* / *10000* | The token is wrong or missing permissions. Make a new one exactly as in step 4 and replace the `CLOUDFLARE_API_TOKEN` secret. |
| The relay job is red but the game still deployed | That's on purpose: a failed relay never breaks the game. Online just stays off until the relay job is green. |

## Free plan limits worth knowing

The numbers are Cloudflare's free plan at the time of writing; check *Workers & Pages → Plans* for today's figures. Nothing is charged on the free plan. If a limit is reached, new online matches fail until the next day (UTC), and the rest of the game keeps working.

| Limit | Free plan | What it means here |
|---|---|---|
| Requests | 100,000 per day | One 3-minute match is about 400 billed requests (WebSocket messages count 20 per request). That's **about 250 matches a day**. |
| Durable Object time | 13,000 GB-s per day | About 25 GB-s per match, so roughly 500 matches. The request limit is reached first. |
| Storage writes | 100,000 rows per day | The game saves a room about 15 times a match, so thousands of matches. |
| CPU per request | 10 ms | Every message needs well under 1 ms. The end-of-match replay check is split into small slices to stay inside this. |
| Rooms | 1 per code; deleted 30 min after they're done | Nothing piles up. |

Anti-cheat and fairness limits are built in:

- each device can create 10 rooms and try 40 joins per 10 minutes;
- each player is limited to about 6 moves a second;
- emotes are limited to one every 2 seconds.

Friend battles don't change trophies.
