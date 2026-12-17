# Site Reliability Engineering — DukaFlow

This document is the operational contract for the DukaFlow deployment: what we measure, what
wakes a human, what to do when it happens, and what we learned afterwards. It describes the
system that actually exists — a single EC2 instance — not an aspirational platform.

Scope: the dev/staging environment in `eu-north-1` (`51.21.136.85`, app on port 8080), its
monitoring stack and the CI/CD pipeline that deploys it. Not in scope: multi-region failover,
managed databases, 24/7 staffing, log aggregation.

---

## 1. Service level objectives

| SLI | Definition | SLO (30-day rolling) | Measured by |
| --- | --- | --- | --- |
| Availability | Share of API requests answered without a 5xx | **99.0 %** | `dukaflow:http_error_ratio:1h` from `dukaflow_http_requests_total` |
| Edge reachability | `GET /` and `GET /api/health` return 200 | **99.5 %** | `probe_success{job="blackbox"}` (in-VM) + the external canary |
| Latency | p95 API request duration | **≤ 800 ms** | `histogram_quantile(0.95, dukaflow_http_request_duration_seconds)` |
| Database availability | `SELECT 1` succeeds on scrape | **99.5 %** | `dukaflow_db_up` |

**Error budget.** A 99 % objective leaves 1 % of requests, roughly **7 h 12 m of full downtime per
30 days**. Burn-rate alerts (section 4) fire on the *rate* of consumption, not on a single spike:

- `SloFastBurn` — >2 % of requests failing for 5 m (and over 1 h): the budget would be gone in
  under a day → page, treat as an incident.
- `SloSlowBurn` — >0.5 % failing for 30 m: the objective will be missed if the trend holds →
  investigate in business hours.

**Error-budget policy.** Once a month's budget is exhausted: only reliability work and rollbacks
ship until the SLO is met again. This is a written rule precisely so a future team does not have
to relitigate it under pressure.

---

## 2. Observability architecture

```
                  GitHub Actions (outside AWS)
                  └─ canary.yml every 15 min → / and /api/health ──► GitHub issue on failure

  EC2 t3.small (2 vCPU / 1.9 GiB / 20 GiB disk / 2 GiB swap)
  ├─ dukaflow (app project)              ├─ dukaflow-monitoring (separate project)
  │   ├─ frontend :8080 → nginx :80      │   ├─ prometheus   :9090  256 MB  7 d / 1.5 GB
  │   │      └─ /api/ → backend:5050     │   ├─ alertmanager :9093   64 MB
  │   ├─ backend  :5050                  │   ├─ grafana      :3000  192 MB  (127.0.0.1 only)
  │   │      ├─ /api/health (DB probe)   │   ├─ node-exporter        48 MB
  │   │      └─ /metrics  (Prometheus)   │   ├─ cadvisor            160 MB
  │   └─ db postgres:19-alpine           │   └─ blackbox-exporter    48 MB
  └──────────────────────────────────────────────────────────────────────────────
     Access: Grafana through an SSM port-forward (`npm run monitor:tunnel`); no inbound port.
```

Design decisions worth knowing:

- **Separate Compose project.** `dukaflow-monitoring` is started by `deploy/monitoring-setup.sh`
  after the app reports healthy. A monitoring failure is logged and **never fails a deployment**,
  and `docker compose up` for the app cannot restart or remove monitoring containers.
- **Nothing is published to the internet.** Prometheus, Alertmanager and the exporters have no
  host ports; Grafana binds `127.0.0.1:3000`. The Security Group is unchanged: access is an SSM
  port-forward, authorised by IAM rather than by a password on the public internet.
- **Bounded resources.** Every service has a `mem_limit`; Prometheus keeps 7 days / 1.5 GB; JSON
  logs rotate at 10 MB × 3. Measured baseline 2026-12-16: 1.25 GB available, app containers ~90 MB,
  so the budget is real rather than aspirational.
- **Config lives in git.** Rules, routing, dashboards and provisioning live in
  `deploy/monitoring/`; the VM only receives copies through the release bundle. Validation runs in
  CI (`promtool`, `amtool`, `docker compose config`, `jq`) and again on the host before start.
- **Secrets stay out of git.** `alertmanager.yml` is rendered on the host from
  `alertmanager.yml.tpl`, so the Slack URL exists only in SSM and in a 0600 file on the instance.

### Metrics exposed by the application

| Metric | Type | Why |
| --- | --- | --- |
| `dukaflow_http_requests_total{method,route,status}` | counter | RED metrics; route templates (`/api/products/:id`) keep cardinality bounded |
| `dukaflow_http_request_duration_seconds{...}` | histogram | p50/p95/p99 and the latency objective |
| `dukaflow_db_up` | gauge on scrape | database reachability, the same probe `/api/health` uses |

---

## 4. Alerts

Every rule lives in `deploy/monitoring/prometheus/rules/` and carries `severity`, `component`,
`summary`, a `description` that states the impact, and a `runbook_url` pointing at section 7.

| Alert | Severity | Condition | Means |
| --- | --- | --- | --- |
| `BackendDown` | critical | `up{job="backend"} == 0` for 2 m | Prometheus cannot scrape the API: process or container gone |
| `EndpointProbeFailing` | critical | `probe_success == 0` for 2 m | Nginx cannot serve `/` or `/api/health` — what users see |
| `DatabaseDown` | critical | `dukaflow_db_up == 0` for 1 m | API is up but `SELECT 1` fails: writes will fail |
| `SloFastBurn` | critical | error ratio >2 % over 1 h **and** 5 m | Burning the monthly budget in hours |
| `DatabaseSlow` | warning | `dukaflow_db_query_duration_seconds > 0.25` for 10 m | Contention, long query, or host swapping |
| `SloSlowBurn` | warning | error ratio >0.5 % over 1 h for 30 m | Drifting away from the 99 % objective |
| `ApiLatencyP95High` | warning | p95 > 800 ms for 10 m | Latency objective broken |
| `HostDiskLow` | warning | root filesystem <15 % free for 10 m | Image pulls and Postgres writes are at risk |
| `HostDiskWillFillIn4h` | critical | >70 % used **and** `predict_linear` hits 0 within 4 h | Storage exhaustion is imminent |
| `HostMemoryHigh` | warning | >92 % used for 10 m | On a 2 GB host this precedes OOM kills |
| `HostSwapInUse` | warning | >256 MB swapped for 15 m | Working set no longer fits in RAM; latency follows |
| `ContainerDown` | critical | `container_last_seen` older than 180 s | A named app container disappeared |
| `ContainerRestarting` | warning | `changes(container_start_time_seconds[15m]) > 0` | Crash loop or OOM kill (a deploy restart is expected) |
| `ContainerMemoryHigh` | warning | working set >350 MB for 15 m | Leak or oversized query result |
| `TargetMissing` | warning | `up{job=~"node\|cadvisor"} == 0` for 5 m | Monitoring blind spot — host alerts cannot fire |
| `HostLoadHigh` | info | load1 > 1.5 × vCPU for 15 m | CPU saturation / burstable credit exhaustion |
| `ApiTrafficAbsent` | info | zero requests for 30 m | Expected for an idle demo; otherwise a proxy problem |
| `Watchdog` | none | `vector(1)` | Always firing, routed to a null receiver: proves evaluation + routing |

### Routing and inhibition

| Severity | Receiver | Repeat |
| --- | --- | --- |
| critical | Slack | 1 h |
| warning | Slack | 4 h |
| info | Slack | 12 h |
| none (`Watchdog`) | `watchdog-null` | 5 m (never sent anywhere) |

Grouping is `[alertname, severity, component]` with a 10 s group wait — one message per problem, not
one per affected target. Resolutions are delivered (`send_resolved: true`) so the channel shows
recovery without anyone asking.

Inhibition prevents a page storm from a single fault:

- A critical `BackendDown` / `DatabaseDown` / `EndpointProbeFailing` **silences warnings and info for
  the same component** (symptoms of the same outage).
- `DatabaseDown` additionally silences `BackendDown` and `EndpointProbeFailing`, because they are
  the predictable consequence — the database alert is the one that names the cause.

### Detection outside the VM

`BackendDown` cannot fire if the host or Prometheus is dead, so `.github/workflows/canary.yml`
probes `http://51.21.136.85:8080/` and `/api/health` from GitHub every 15 minutes, opens a
`[canary] DukaFlow is unreachable` issue on failure and closes it after recovery. It also covers
network faults between the internet and AWS that the VM cannot observe about itself.

---

## 5. Enabling Slack

Alertmanager needs one secret. It is stored as a SecureString parameter and rendered into a 0600
config on the instance; it never appears in git, in the bundle, or in logs.

1. Slack → *Apps* → **Incoming Webhooks** → *Add to Slack* → choose the channel → copy the URL.
2. Store it (prompts hidden, value never printed):

   ```powershell
   npm run monitor:secrets          # also creates a random Grafana admin password
   ```

3. Apply it on the VM — either push any commit (the deploy re-runs the setup), or run the setup
   directly:

   ```powershell
   aws ssm send-command --document-name AWS-RunShellScript --targets Key=tag:Name,Values=dukaflow-vm `
     --parameters 'commands=["bash /opt/dukaflow/monitoring-setup.sh"]'
   ```

4. Prove the path end to end (this is also the game-day test):

   ```bash
   # on the VM
   docker exec dukaflow-monitoring-alertmanager-1 amtool alert add TestAlert \
     --alertmanager.url=http://127.0.0.1:9093 severity=critical component=test
   ```

   The message must appear in Slack within seconds; resolving it
   (`amtool alert add ... --end=1m`) must produce a resolved message.

5. **Revoking**: delete the webhook in Slack, then
   `npm run monitor:secrets -- -Force` with a fresh URL. A leaked URL is a posting credential for
   that channel, so treat it like a password.

If the parameter is absent the stack still starts: Alertmanager uses an unreachable placeholder

---

## 6. Incident response

### Severity and response times

| Severity | Definition | Examples | Acknowledge | Mitigate | Postmortem |
| --- | --- | --- | --- | --- | --- |
| **SEV1** | Users cannot use the product | App down, database down, disk full | 5 min | 30 min (rollback/restart) | within 48 h |
| **SEV2** | Degraded, objective at risk | Error ratio burning budget, p95 > 800 ms, crash loop | 15 min | 2 h | within 48 h |
| **SEV3** | Warning, no user impact yet | Disk 85 %, memory >92 %, exporter missing | next business day | 3 days | optional |
| **SEV4** | Informational | Load high, no traffic | — | backlog | no |

### Roles (single-operator reality)

One person wears all hats, so the process is sequential by design instead of pretending to be
parallel:

1. **Commander** — decides mitigation and owns the timeline. Rule one: *stop the bleeding before
   diagnosing*. Restoring service with a rollback never needs further approval.
2. **Scribe** — a GitHub issue labelled `incident` (the canary opens one automatically). Every
   action gets a UTC timestamp; this becomes the postmortem timeline.
3. **Communicator** — the same issue is the status page: what is broken, who is affected, what we
   are doing, when the next update comes.

### Lifecycle

1. **Detect** — Slack alert, canary issue, or a user report. The clock starts at detection.

---

## 7. Runbooks

All commands run on the VM. Get a shell with
`aws ssm start-session --target i-0dd240e80ee4a50d5` (or use `aws ssm send-command` for one-offs).
`/opt/dukaflow` holds the app compose files, `.env` and `release.env`.

```bash
cd /opt/dukaflow
COMPOSE="docker compose --env-file .env --env-file release.env -f docker-compose.prod.yml"
```

### BackendDown
```bash
docker ps --format '{{.Names}} {{.Status}}'
$COMPOSE logs --tail 100 backend
$COMPOSE up -d backend          # restart first; a crash loop on a schema error needs Rollback
```

### EndpointProbeFailing
Nginx, or the API behind it, is failing. `curl -v http://127.0.0.1:8080/api/health` from the host.
If the host is fine but the probe fails, read `docker logs dukaflow-frontend-1` and restart
`frontend`.

### DatabaseDown
`docker ps | grep db`, `docker logs dukaflow-db-1 --tail 50`, and `df -h /` — a full disk is the most
common cause on this box. If the container is up but auth fails, confirm `POSTGRES_PASSWORD` in
`/opt/dukaflow/.env` matches what the API got; both come from `/dukaflow/dev/*`, so a half-applied
rotation breaks logins.

### DatabaseSlow
Compare `dukaflow_db_query_duration_seconds` with host memory and swap on the infrastructure
dashboard. Swap in use means the host is over-committed: stop a non-essential container
(`dukaflow-monitoring-cadvisor-1` first) before touching the database.

### TargetMissing
`docker ps | grep -E 'node-exporter|cadvisor'`, then
`docker compose -p dukaflow-monitoring -f /opt/dukaflow/monitoring/docker-compose.monitoring.yml restart node-exporter`.

### ContainerDown / ContainerRestarting
```bash
docker inspect dukaflow-backend-1 --format '{{.State.Status}} OOM={{.State.OOMKilled}} restarts={{.RestartCount}}'
docker logs --tail 100 dukaflow-backend-1
```
`OOM=true` is memory, not code: free memory (see HostMemoryHigh) and re-check. A single restart right
after a deploy is expected — annotate it in the incident instead of chasing it.

### ContainerMemoryHigh
`docker stats --no-stream`. If the API grows without bound, record the release SHA and file a bug;
mitigate by restarting the container (it returns to ~50 MB), not by raising limits.

### HostDiskLow / HostDiskWillFillIn4h
```bash
df -h /; docker system df
docker image prune -f
docker builder prune -f
# only if the volume itself is too small (terraform.tfvars root_volume_size):
sudo growpart /dev/nvme0n1 1 && sudo resize2fs /dev/nvme0n1p1
```
Prometheus is capped at 1.5 GB. If it is the consumer, lower
`--storage.tsdb.retention.time` rather than deleting the volume.

### HostMemoryHigh / HostSwapInUse / HostLoadHigh
Order of sacrifice: stop `cadvisor` (metrics only) → stop `grafana` (dashboards) → restart the API.
Never stop `db` to free memory: that turns a performance incident into an outage.

### SloFastBurn / SloSlowBurn / ApiLatencyP95High
Break the error ratio down with
`sum by (route,status) (rate(dukaflow_http_requests_total[10m]))`, then check
`dukaflow_db_query_duration_seconds`. 5xx concentrated on one route after a deploy is a regression →
roll back. Spread across routes with a slow database → use the DatabaseSlow runbook.

### ApiTrafficAbsent
Usually an idle demo environment. Confirm the probe path still works
(`curl http://127.0.0.1:8080/api/health`), then close as informational.

### External canary
The canary issue means GitHub cannot reach the app, which may be the network, the Elastic IP, the
Security Group or a dead instance. Check `aws ec2 describe-instance-status --include-all-instances`,
the EIP association, and the 8080 rule. Prometheus on the box cannot observe this class of failure —
that is why the canary exists.

### Rollback
Every release is an immutable bundle at `s3://dukaflow-artifacts-…/releases/<sha>/bundle.tgz` with
images tagged `sha-<sha>`; ECR keeps the last ten tags. Redeploy a previous release with:

```bash
cd /opt/dukaflow
BUNDLE_S3=s3://dukaflow-artifacts-792065180212-eu-north-1/releases/<previous-sha>/bundle.tgz \
ECR_REGISTRY=792065180212.dkr.ecr.eu-north-1.amazonaws.com \
  bash remote-deploy.sh
```


---

## 9. Game day — 2026-12-17 (executed)

Two incidents were injected on the live VM (`i-0dd240e80ee4a50d5`) with the monitoring stack
running. All times are UTC, taken from the host clock in the same SSM invocation, and every alert
line below is copied from `amtool alert query` against the running Alertmanager.

### Drill 1 — SEV1, API process killed

| Time | Event |
| --- | --- |
| 07:19:30 | `docker stop dukaflow-backend-1` (incident injected) |
| 07:21:43 | **`BackendDown`** active — "API is down (Prometheus cannot scrape it)" |
| 07:21:58 | **`EndpointProbeFailing`** active for `http://frontend/api/health` — the user-visible symptom |
| 07:23:07 | `docker start dukaflow-backend-1` (mitigation) |
| 07:24:47 | `/api/health` → `{"status":"ok","uptimeSeconds":100,"database":"up"}`; only `Watchdog` active |

Detection took **2 m 13 s** (the `for: 2m` window plus one scrape interval) and the service was
verified healthy **1 m 40 s** after the mitigation. Total time to restore: **5 m 17 s** — well inside
the 30-minute SEV1 objective, and the error budget for the month (7 h 12 m) was barely touched.

### Drill 2 — SEV1, database killed (and an inhibition test)

| Time | Event |
| --- | --- |
| 07:25:46 | `docker stop dukaflow-db-1` (incident injected) |
| 07:26:58 | **`DatabaseDown`** active — "PostgreSQL is unreachable from the API" |
| 07:26:58 | `EndpointProbeFailing` **did not fire**, although `/api/health` was returning 503 |
| 07:27:57 | `docker start dukaflow-db-1` (mitigation) |
| 07:29:32 | `/api/health` → 200; only `Watchdog` active |

The missing second alert is the designed behaviour: the inhibition rule
`DatabaseDown → BackendDown|EndpointProbeFailing` means one fault produces one page, and the page
names the cause instead of the symptom. Detection was **1 m 12 s** (`for: 1m`), recovery **1 m 35 s**.

### Incident 3 — real disk exhaustion (detected by our own alerts)

Not injected: repeated deploys plus the new monitoring images filled the 20 GB root volume while
this task was being built. The pipeline surfaced it exactly as designed.

| Time | Event |
| --- | --- |
| 07:58:34 | **`HostDiskWillFillIn4h`** active — "Root filesystem will be full within 4 hours" (predict_linear over 6 h, usage > 70 %) |
| 09:39:19 | **`HostDiskLow`** active — under 15 % free, so the prediction had already come true |
| 09:39 | A deploy failed mid-pull: `failed to send write … no space left on device` (the previous release kept serving) |
| 09:41 | Runbook applied: `docker image prune -a -f` reclaimed ~8.6 GB (`docker system df` showed 74 % reclaimable) |

What this proved: the prediction alert fires **~1 h 40 m before** the hard failure, and the deploy
guard now refuses to start a half-applied release when space is short. What it exposed: nothing
pruned old release images automatically, so each deploy added ~1.5 GB.

Fixes shipped with this task: `remote-deploy.sh` prunes all unused images after a healthy deploy,
prunes before pulling when free space is below 4 GB, and aborts below 2 GB instead of corrupting a
release. Follow-up (not done here): raise `root_volume_size` to 30 GB and add a scheduled
`docker image prune -af --filter "until=168h"` as a safety net.

### What the drill proved / did not prove

| Claim | Evidence |
| --- | --- |
| Rules are loaded and evaluated | `DatabaseDown`, `BackendDown`, `EndpointProbeFailing` all fired on demand |
| Alertmanager routes | every alert appears in the Alertmanager API with its severity and runbook link |
| Inhibition works | drill 2 produced one alert, not three |
| The heartbeat is alive | `Watchdog` has been `active` continuously since 07:13:43 |
| Recovery is detected | both drills returned to "only Watchdog" without manual intervention |
| **Not** proven here | **Slack delivery** — no webhook is configured yet, so Alertmanager uses its placeholder URL. The receiving side is the only untested link (section 5 wires and tests it in one command) |

### Postmortem — sample from drill 1

```
Incident: SEV1 — API unavailable
Detected: 2026-12-17 07:21:43Z (alert) | Declared: 07:21:58Z | Resolved: 07:24:47Z
Duration: 3 m 04 s user-visible, 5 m 17 s to full verification

Impact: every API call failed; the SPA loaded but all data requests errored.
Cause: the backend container was stopped (drill). In production the equivalent would be a crash
       loop or an OOM kill — the alert path is identical because it watches scrape success, not
       the stop reason.
Detection: BackendDown (2 m window) and the blackbox probe of /api/health.
Mitigation: restart the container, then verify /api/health and wait for the alerts to clear.
What went well: one fault → two alerts, not a storm; the runbook matched reality; recovery
       detection needed no manual action.
What to improve: alert on "no scrape" faster than 2 m for SEV1 paths (try 1 m with a 3-scrape
       confirmation); add automatic restart-on-unhealthy; wire Slack so a human is actually paged.
Action items: [ ] Slack webhook in SSM (owner: operator) [ ] decide OOM vs code regression using
       cAdvisor restarts [ ] add pg_dump to S3 (backups are still a gap).
```

---

## 10. Postmortem template

```
Incident: <SEV> — <one line>
Detected: <UTC> | Declared: <UTC> | Resolved: <UTC> | Duration: <>
Impact: <who, what, how much — quantify with the SLO dashboard>
Timeline: <timestamped actions, from the incident issue>
Root cause: <the mechanism, not "human error">
Why it was not caught earlier: <detection gap>
What went well / what was luck:
Action items: <owner, date, and a link — every action gets an owner>
```

Rules: blameless (fix systems, not people), written within 48 h for SEV1/SEV2, and the action items
are tracked as issues rather than living only in the document.

---

## 11. Verification record (2026-12-17)

Everything in this table was observed on the live instance, not inferred from configuration.

| Check | Command / source | Result |
| --- | --- | --- |
| API metrics | `GET /metrics` (compose network) | `dukaflow_db_up 1`, `dukaflow_build_info{version="<sha>"}`, request counter/histogram present |
| Scrape targets | Prometheus `/api/v1/targets` | **6/6 `up`** — backend, node, cadvisor, prometheus, blackbox ×2 (`lastError` empty) |
| Alertmanager config | `amtool check-config` in the running container | `SUCCESS` — `global`, `route`, **2 inhibit rules**, **2 receivers** |
| Rules loaded | `amtool alert query` | `Watchdog` active since 07:13:43Z (heartbeat proves evaluation + routing) |
| Setup script | `monitoring-setup.sh` from `main` | `monitoring ready: 6 targets up` at 09:34:11Z (manual run) and again from the deploy pipeline at 09:56:09Z followed by `monitoring ok` |
| Dashboards | Grafana provisioning log + mounted files | `finished to provision dashboards`; 2 JSON dashboards present |
| Memory footprint | `docker stats --no-stream` | prometheus 93 MB, grafana 56 MB, alertmanager 46 MB, cadvisor 23 MB, node 11 MB, blackbox 8 MB ≈ **238 MB**; ~1.05 GB available |
| Swap | `free -m` after `vm-bootstrap.sh` | **4096 MB** (was 2047 MB; the script now enforces its documented size) |
| External canary | GitHub Actions run `50002108561` | `success` from GitHub's network |
| SEV1 drill (API) | game day, section 9 | detected 2 m 13 s, resolved, alerts cleared |
| SEV1 drill (database) | game day, section 9 | detected 1 m 12 s, resolved, **inhibition held** |
| Slack delivery | — | **not yet**: no webhook in SSM; the receiver is configured and validated, the send is the one untested link |

The script pulls, migrates, restarts and health-checks. A rollback across a schema change needs
thought first — Prisma migrations here are forward-only — so prefer a release that is
schema-compatible and record any exception in the incident.

---

## 8. Known limitations

- **One instance, no redundancy.** Any host failure is a full outage until the instance returns.
  The SLOs above are honest about that: 99 % availability is achievable with careful deploys, not
  with HA.
- **2 GB RAM, 2 GB swap.** Monitoring was sized to fit (~250–350 MB steady state). There is no room
  for log aggregation (Loki) or long retention on this host.
- **Alertmanager is single-replica** and its silences live in a Docker volume; a host loss loses
  pending silences, not alert history (Prometheus retains 7 days).
- **The canary runs every 15 minutes**, so external failures are detected with up to 15 minutes of
  delay. GitHub disables scheduled workflows in repositories with no activity for 60 days — check
  the Actions tab if the canary stops appearing.
- **No automated database backups.** A disk failure risks data; `pg_dump` to S3 is the next
  reliability investment, not something this task delivered.
- **Operator credentials are scoped**: the `dukaflow` IAM user can deploy and start SSM sessions but
  cannot write SSM parameters or IAM policies, so secrets are created with a console session (see
  section 5).

2. **Acknowledge** — create/claim the `incident` issue, set severity, record the first timestamp.
3. **Triage (≤15 min)** — three questions: *is it us or AWS?*, *is it the release?*, *what does the
   cheapest fix cost?* Start with the overview dashboard top row (probes, API, DB) and the last
   deploy.
4. **Mitigate** — in order, stopping as soon as the symptom clears: rollback → restart the affected
   container → restart the stack → grow disk / resize instance. Root-cause work comes after service
   is restored.
5. **Verify** — `/api/health` returns 200 with `database: up`, probes green for 10 minutes, and the
   Slack message shows `resolved`.
6. **Communicate** — close the issue with a summary; never close silently.
7. **Learn** — blameless postmortem within 48 h for SEV1/SEV2, with action items, owners and dates.

### Communication templates

```
[SEV1] DukaFlow unavailable — started 12:04Z
Impact: all users; dashboard and login fail.
Status: investigating (probes failing since 12:03Z).
Next update: 12:34Z or on resolution.
```

```
[SEV1] DukaFlow restored — 12:19Z (15 min)
Cause: pushed a deployment that failed health checks.
Fix: rolled back to sha-<previous> through the pipeline.
Follow-up: postmortem by 2026-12-18.
```

### When you cannot get in

If SSM does not answer, the instance is likely wedged (OOM or full disk). Escalate through the AWS
console: check `describe-instance-status`, reboot, and if it does not return, replace the instance
and redeploy — infrastructure is Terraform-managed with state in S3, so replacement is reproducible.
The Postgres volume is the data-loss risk; check it before building a new instance and record the
decision in the incident.

URL, alerts remain visible through the API/dashboard, and the setup log says
`slack receiver: disabled`.

| `dukaflow_db_query_duration_seconds` | gauge | `SELECT 1` latency — early warning for contention or swapping |
| `dukaflow_build_info{version}` | gauge | which release is actually serving |
| `process_*`, `nodejs_*` | defaults | GC, event-loop lag, RSS |

`/metrics` is served by the API on the Compose network. Nginx proxies only `/api/`, so it is not
reachable from the internet.

---

## 3. Dashboards

Provisioned as code (read-only in the UI), folder **DukaFlow**:

| Dashboard | Answers |
| --- | --- |
| `DukaFlow — Service Overview` | Up/down (probes, API, DB), error ratio, p95, running release, request rate by status |
| `DukaFlow — Infrastructure & Containers` | CPU, memory, root filesystem, swap, load, per-container working set and restarts |

```powershell
npm run monitor:tunnel      # SSM port-forward to 127.0.0.1:3000
# then http://localhost:3000 — user "admin", password from SSM /dukaflow/monitoring
```
