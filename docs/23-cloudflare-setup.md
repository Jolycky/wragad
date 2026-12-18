# Setting up Wragad on Cloudflare

Status: written on 18 December 2026 from the first deploy to a real Cloudflare account. The deploy, the database tables, and the Access gate were tried there. Email has not arrived this way, because that account has no domain.

## What this setup gives you

| Part | On this setup |
|---|---|
| The pages and the database | Yes. The Worker serves every page and keeps the data in D1 |
| Login | Yes. Cloudflare Access asks for your email and a six digit code before any request reaches the app |
| Address | `tracker-pengeluaran.<your subdomain>.workers.dev`. No domain needed |
| Email arriving through Email Routing | No. Email Routing needs a domain on your Cloudflare account, and the account this was written on has none |
| Pulling email from Gmail | No. That exists only in the Docker and Node versions |
| The webhook, `POST /webhooks/email` | Not usable from outside yet. Access stands in front of it too, no service token has been made, and it has its own lock, `WEBHOOK_SECRET` |

## Before you start

- A Cloudflare account with Zero Trust turned on. The Free plan is enough for one person. Turning it on asks you to pick a team name, which becomes `<team>.cloudflareaccess.com`.
- `npm install` has been run, and `npx wrangler login` has been done once.

## Steps

The order matters. The address is opened last, after Access is in place and has been tried.

### 1. Create the database

```bash
npx wrangler d1 create tracker
```

Copy the `database_id` it prints.

### 2. Make your own config file

```bash
cp wrangler.jsonc wrangler.local.jsonc
```

In `wrangler.local.jsonc`, replace the placeholder `database_id` with the one you copied. Leave `workers_dev` and `preview_urls` at `false` for now. The file is in `.gitignore`, so the id stays out of git. Every command below uses it through `-c wrangler.local.jsonc`.

### 3. Create the tables

```bash
npx wrangler d1 migrations apply tracker --remote -c wrangler.local.jsonc
```

Every file in `migrations/` is applied in order, each with a tick. Afterwards the database holds the same tables the Docker version has, plus `d1_migrations`, which Wrangler keeps for itself.

### 4. Deploy the Worker, still without an address

```bash
npx wrangler deploy -c wrangler.local.jsonc
```

The last lines say `No targets deployed`. That is what you want here: the Worker exists, but nothing on the internet can reach it. Deploying again later keeps the secrets you set.

### 5. Put Access in front of the Worker

Do this before any address is open. Access attaches to the Worker itself, so every address the Worker ever gets (workers.dev, a route, a custom domain) is covered, not one host name.

This was done through the API. Make a token in the dashboard (My Profile, API Tokens) with two account permissions, named as in the API reference: Access: Apps and Policies Write, and Workers Scripts Read. The second one is only for finding the Worker's id with `GET /accounts/$ACCOUNT_ID/workers/workers` (the item named `tracker-pengeluaran`). Then:

```bash
curl "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/access/apps" \
  --request POST \
  --header "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  --json '{
    "type": "self_hosted",
    "name": "Wragad",
    "destinations": [{ "type": "worker", "worker_id": "<the worker id>" }],
    "policies": [{
      "name": "Owner only",
      "decision": "allow",
      "include": [{ "email": { "email": "you@example.com" } }]
    }]
  }'
```

The policy has one rule, your own email, and nothing else. Zero Trust signs people in with a one-time PIN by default. A session lasts 24 hours.

Here the same request was sent through Claude's Cloudflare connector, not with curl and a hand-made token. The curl form above follows the API reference and was not run as written.

The dashboard has the same thing under Workers & Pages, the Worker, the Access tab, "Protect this Worker behind Access", "All traffic". That route comes from Cloudflare's documentation. It was not the one used here.

### 6. Open the address

Only now open the `workers.dev` address. Set `"workers_dev": true` in `wrangler.local.jsonc` and deploy again. Or switch it on in the dashboard (the Worker, Settings, Domains & Routes), and also set the file to `true`: the file decides, so the next deploy would turn the address off again otherwise. Keep `preview_urls` at `false`, because nothing here needs preview addresses.

The address is `https://tracker-pengeluaran.<your subdomain>.workers.dev`. The Workers & Pages overview shows the subdomain.

### 7. Check that strangers are refused, before you type anything real

```bash
HOST=tracker-pengeluaran.<your subdomain>.workers.dev
for p in / /transactions /no-such-page; do
  curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST$p"
done
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" -X POST "https://$HOST/webhooks/email"
```

Every line must start with `302` and point at `https://<team>.cloudflareaccess.com/cdn-cgi/access/login/...`. A `200`, JSON, or any page from Wragad means Access is not in front. Turn the address off at once (see "Turning it off").

In the first seconds after the address opens, some requests can answer `404` with the plain text `error code: 1042`, or not answer at all. That comes from Cloudflare, not from Wragad, and it stopped within about ten seconds when it was tried. Run the check again after a minute before you trust it.

### 8. Sign in

Open the address in a browser. Type your email, then the six digit code Cloudflare sends you.

## Watching it

```bash
npx wrangler tail tracker-pengeluaran -c wrangler.local.jsonc
```

This shows every request that gets past Access, with its status and its `outcome`. `ok` is normal. `exceededCpu` means the request used more than the 10 ms of CPU the Free plan gives, and the visitor saw Cloudflare error 1102. If that happens on a page you use often, the options are the paid plan or a lighter page.

## Turning it off

Switch off the workers.dev address (the Worker, Settings, Domains & Routes, or `"workers_dev": false` and deploy again). The data stays in D1.

To remove everything: `npx wrangler delete -c wrangler.local.jsonc`, `npx wrangler d1 delete tracker`, and delete the "Wragad" application under Zero Trust, Access.

## What this does not cover

- **Email.** Email Routing and the `email()` handler need a domain on your account. Without one, no email can reach the Worker. With one, the steps are 9 to 13 in [06-rencana-fase-1.md](06-rencana-fase-1.md). Email that comes in through Email Routing reaches the `email()` handler, which is separate from the webhook, and that path was not tried here.
- **The webhook, `POST /webhooks/email`.** It has two locks, and a caller has to pass both. The first is Access, which needs a service token or a bypass rule, because Access stands in front of this address too. The second is the app's own secret: set it with `npx wrangler secret put WEBHOOK_SECRET -c wrangler.local.jsonc`, and send it as `Authorization: Bearer <the secret>`. Without that secret set, the app refuses every webhook call, even one that got past Access.
- **A real sign-in.** The one-time code and the pages behind Access were not tried when this was written. The checks below were made from outside, without signing in.
- **Checking the login inside the app.** Wragad does not read the Access token. It relies on Access being attached to the Worker. A later option is to refuse any request where `ctx.access` is empty, so a mistake in the Access settings fails closed. That is not built.

## What the first deploy showed

| Check | Result |
|---|---|
| Bundle | 2,160 KiB, 575 KiB compressed. Startup 55 ms |
| Tests on the deployed code | 244 of 244 pass. That is the Node and SQLite run. Cloudflare itself has no tests in CI |
| Strangers | In five rounds, 40 of 40 requests (pages, a missing page, the webhook) answered `302` to the Access login. None came from the app |
| Fake identity | A made-up `Cf-Access-Authenticated-User-Email` header, a made-up `Cf-Access-Jwt-Assertion` header, and a made-up `CF_Authorization` cookie each still got the `302` |
| First seconds | Some requests answered `404 error code: 1042`, and one got no answer. Both stopped on their own |
