# Monitoring: Prometheus, Loki, Alloy, Grafana

This stack is optional. The app runs normally without it, and for one user `docker compose logs` is really enough. It is here as learning material: how apps are monitored at work.

## Two kinds of data

| Kind | Answers | Example in Wragad | Stored in |
|---|---|---|---|
| Metrics | How many, how often | Number of requests answered with 500 | Prometheus |
| Logs | What exactly happened | The line `Migration 0002_transaksi.sql failed` | Loki |

Metrics are cheap to store and fast to count, but they carry no story. Logs carry the story, but they are expensive to count. That is why both are used together: metrics tell you something is wrong, logs explain what.

## Who does what

```mermaid
flowchart LR
  wragad[Wragad] -->|/metrics, scraped every 15 seconds| prom[Prometheus]
  wragad -->|container logs| alloy[Alloy]
  alloy -->|push| loki[Loki]
  prom --> grafana[Grafana]
  loki --> grafana
  kamu[You in the browser] --> grafana
```

| Service | Job | Address |
|---|---|---|
| Prometheus | Scrapes numbers from `/metrics` every 15 seconds and stores them | http://localhost:9090 |
| Loki | Stores logs | Not exposed |
| Alloy | Reads container logs through the Docker socket and sends them to Loki | Not exposed |
| Grafana | Where you look at both | http://localhost:3000 |

The data flows in different directions. Prometheus pulls: it goes to the app. Loki receives: Alloy pushes logs to it.

## Running

1. Set the Grafana admin password in `.env`. Make a random value with `openssl rand -hex 16`:

   ```
   GRAFANA_ADMIN_PASSWORD=
   ```

2. Run the app together with the stack:

   ```bash
   docker compose -f compose.yaml -f compose.pantau.yaml up -d --build
   ```

   `--build` rebuilds the app image. The old image does not have `/metrics` yet.

3. Open http://localhost:3000 and log in as `admin` with the password from step 1.

To stop, use the same two files. The data stays in the volumes:

```bash
docker compose -f compose.yaml -f compose.pantau.yaml down
```

## Numbers the app provides

The `/metrics` address only exists on the Docker and laptop path. The code is in `src/metrics.ts`.

| Name | Type | Content |
|---|---|---|
| `wragad_http_requests_total{status}` | Counter | Requests answered, per status code. Requests to `/metrics` itself are not counted. |
| `wragad_emails_total{result}` | Counter | Emails received by the webhook endpoint: `baru` or `ganda` |
| `wragad_start_time_seconds` | Gauge | When the app started |

Counts are kept in memory and go back to zero every time the app restarts. That does not break the graphs: the `rate()` and `increase()` functions in Prometheus recognize a counter that starts from zero again.

## Trying it in Grafana

Open the Explore menu, pick the data source, then type a query.

Prometheus source, the query language is PromQL:

```
wragad_http_requests_total
sum by (status) (increase(wragad_http_requests_total[1h]))
time() - wragad_start_time_seconds
```

Second line: number of requests per status in the last hour. Third line: how many seconds the app has been up.

Loki source, the query language is LogQL:

```
{service="wragad"}
{service="wragad"} |= "failed"
```

The second line only shows log lines that contain the word "failed".

There is no ready-made dashboard yet. Build the panels from the queries above once you have your real data.

## Security

- **All ports are bound to `127.0.0.1`.** Prometheus has no login, so it must not be visible from the network.
- **`/metrics` has no secret.** It is guarded the same way as the other pages: the port is only open to this computer, and the host name is checked. It only holds counts. Test BB-20 makes sure sender addresses, subjects, and Message-IDs do not show up there.
- **Other containers can open the app.** While this stack runs, the name `wragad` passes the host check. So Prometheus, Loki, Alloy, and Grafana can open every page of the app without logging in, including the email list. If one of them is compromised, email contents can be read too.
- **Logs can hold personal data.** Right now the app only logs startup lines and errors. If a parser logs something later, do not log email contents, money amounts, or merchant names: everything that goes into the log is also stored in Loki.
- **Alloy holds the Docker socket.** This is the biggest cost of this stack. Anyone who compromises Alloy can give orders to Docker on your computer, and `:ro` in the compose file does not prevent that. Alloy also runs as root, without the dropped privileges the other services have. If that cost is too high, remove the `alloy` service and read logs with `docker compose logs`.
- **Usage statistics are turned off** in Grafana, Loki, and Alloy. By default all three send reports to Grafana Labs. The new version check in Grafana is turned off too. This does not mean the three are cut off from the internet: other features, such as installing a Grafana plugin, can still fetch data from outside.
- **The Grafana password does not reach the app.** The app reads `.env` too, so `compose.yaml` blanks `GRAFANA_ADMIN_PASSWORD` for the `wragad` service.
- **Image versions are pinned** in `compose.pantau.yaml`. Updating them means changing the numbers there through a pull request.

## Good to know

- **Memory**: the four services use about 550 MB right after starting, 360 MB of it Grafana. The app itself uses 26 MB.
- **Logs in Loki are not deleted automatically.** The image's default settings have no age limit. To throw everything away: `docker volume rm wragad_loki-data` while the stack is down.
- **Prometheus keeps 15 days**, its default.
- **The host name `wragad` is added to `ALLOWED_HOSTS`** by `compose.pantau.yaml`, because Prometheus calls the app by that name.
- **The Cloudflare path has no `/metrics`.** Counts in memory do not survive between requests on Workers.
