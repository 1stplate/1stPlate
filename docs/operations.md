# Operations: the hosted instance

## What runs where

| Thing | Value |
|---|---|
| URL | https://app.1stplate.com (custom domain, Fly-issued certificate); also https://1stplate.fly.dev |
| Fly organisation | `1stplate` |
| App | `1stplate`: one shared-cpu machine, 512 MB, region `lax` |
| Database | `1stplate-db`: unmanaged Fly Postgres, 1 GB volume, region `lax` |
| Database name and user | `firstplate` (Fly's attach command rejects names that start with a digit) |
| Backup role | `backup`: read-only (`pg_read_all_data`), used only by the backup workflow |
| Secrets on the app | `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `ADMIN_EMAIL`, `ADMIN_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `SIGNUP_ALERT_EMAIL`, `PURGE_SECRET`, `HOSTED_PLANS`, `LICENSE_SIGNING_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `ANTHROPIC_API_KEY`, `AI_MODEL`, `AI_COACH_MODEL` |
| Email | Resend, sending as `no-reply-1stplate@palouse.ai` (see below) |
| Admin area | https://admin.1stplate.com (see below) |

One machine always runs (`min_machines_running = 1`), so routine reminders
go out on time. Extra machines stop when idle. Migrations and the built-in
exercise library are applied when the machine boots.

## Deploy

From the repo root:

```sh
fly deploy -a 1stplate --ha=false
```

`--ha=false` keeps it to one machine. Deploys are manual; nothing deploys on
push.

## Check

```sh
curl https://1stplate.fly.dev/api/v1/health     # {"status":"ok"} means app and database are up
fly status -a 1stplate
fly logs -a 1stplate
```

## Admin area

The same app serves the admin area. `ADMIN_URL` gives it its own host, whose
root shows the `/admin` pages; the app's own host then answers 404 for
`/admin`. Only the account whose email matches `ADMIN_EMAIL` gets in. Every
other account sees "Not an admin account", and the API answers 403. The
admin area signs in separately from the app, because cookies belong to one
host.

One-time setup:

```sh
fly secrets set -a 1stplate ADMIN_EMAIL=<owner email> ADMIN_URL=https://admin.1stplate.com
fly certs add admin.1stplate.com -a 1stplate
# then at the DNS provider: CNAME admin -> 1stplate.fly.dev (fly certs show lists exact records)
fly certs show admin.1stplate.com -a 1stplate
```

Self-hosters need neither setting: the admin area is at `/admin` and belongs
to the first account created.

## Email

Sign-up confirmation, password reset and the "password changed" notice go
out through [Resend](https://resend.com) from `no-reply-1stplate@palouse.ai`.
The `palouse.ai` domain has to stay verified in Resend (SPF and DKIM records
at the DNS provider), or sends fail.

One-time setup:

```sh
# Resend dashboard: API Keys -> create a key with "Sending access" for palouse.ai
fly secrets set -a 1stplate RESEND_API_KEY=re_... EMAIL_FROM="1stPlate <no-reply-1stplate@palouse.ai>"
```

Setting the secrets restarts the app. From then on new accounts must confirm
their email before they can sign in, and existing accounts get a
confirmation link the first time they sign in. Send failures are logged as
`[email] ... failed` in `fly logs`; Resend's dashboard shows each delivery.

With `SIGNUP_ALERT_EMAIL` set, the instance owner also gets a "New sign-up"
email with the name and address of each new account, sent when the account
is created (before the address is confirmed):

```sh
fly secrets set -a 1stplate SIGNUP_ALERT_EMAIL=<owner email>
```

Food photo scans (nutrition labels and meals) need an Anthropic API key. Without it the
scan button doesn't show. `AI_MODEL` defaults to `claude-haiku-5-5`:

```sh
fly secrets set -a 1stplate ANTHROPIC_API_KEY=sk-ant-...
```

The same key runs the in-app AI coach, on `AI_COACH_MODEL` (default
`claude-sonnet-5-5`). People turn it on themselves. On the hosted instance
Pro gets 50 messages a day and Athlete 200.

Anyone can use their own AI instead (Coach → Your AI): by signing in with
OpenRouter, or with a key for Anthropic, OpenAI or an OpenAI-compatible
server. It runs the coach and scans with no daily limit. Keys are encrypted with a key made from
`BETTER_AUTH_SECRET`. On a shared server, a compatible server must be at a
public https address.

The sign-up confirmation also invites the new user to the community Discord.
The invite link is `DISCORD_URL` in `apps/web/src/lib/links.ts`, which the
profile page and the "coming soon" pages use too; the website has its own
copy in `src/data/links.ts`. If the invite is ever replaced, change both.

Self-hosters leave all three unset: sign-up works without confirmation, password
reset is unavailable, and emails are written to the log instead. Without
confirmation, sign-up shows whether an address already has an account; that
can't be hidden when anyone can sign up straight away.

## Account deletion and purge

A user can delete their account from the bottom of the profile page. It
closes at once (signed out everywhere, data hidden, an email names the purge
date) and is permanently deleted 30 days later unless they sign in and
restore it. The admin area can put any account under a legal hold, which
stops the purge, and can download an account's data as JSON. The admin can
also delete an account permanently at once (Manage, then Delete account),
skipping the grace period; it needs a reason and the account's email, and
works on any account except the admin's or one under a hold. Every deletion,
restore, purge, hold, lift and export is logged in `account_audit`, shown at
the bottom of the admin page. The design is in
[data-model.md](data-model.md#account-deletion).

The purge runs in two ways; both are idempotent and take a Postgres advisory
lock, so they can overlap safely:

- **In the app**: one minute after the server starts and every six hours
  while it runs. On its own this is enough for an always-on self-host.
- **Daily from GitHub Actions** (`.github/workflows/account-purge.yml`,
  11:41 UTC): in case the machine was stopped, the job calls
  `POST /api/v1/cron/purge`, which wakes it and purges. The run log shows
  only the HTTP status, not how many accounts were purged. It fails if any
  account couldn't be purged; `fly logs` says why.

The workflow needs:

| Name | Kind | What |
|---|---|---|
| `PURGE_URL` | variable | `https://app.1stplate.com`. If it is unset, the job is skipped, so forks don't run it |
| `PURGE_SECRET` | secret | Same value as the app's `PURGE_SECRET` secret |

One-time setup:

```sh
secret=$(openssl rand -base64 32)
fly secrets set -a 1stplate PURGE_SECRET="$secret"
gh secret set PURGE_SECRET -R 1stplate/1stplate --body "$secret"
gh variable set PURGE_URL -R 1stplate/1stplate --body https://app.1stplate.com
```

Without `PURGE_SECRET` the endpoint answers 404 and only the in-app schedule
runs.

Check and trigger:

```sh
gh run list -R 1stplate/1stplate --workflow account-purge.yml   # daily runs
gh workflow run account-purge.yml -R 1stplate/1stplate          # purge now
fly logs -a 1stplate | grep '\[purge\]'                         # "purged N, held N, failed N"
```

The admin page also has **Run purge now**, which shows the counts. A failed
purge of one account is rolled back, logged as `[purge] account <id> could
not be purged`, and retried on the next run; the others go ahead.

**Backups keep purged data.** A purge deletes the rows from the live
database only. The nightly dumps still hold them for 30 days and the volume
snapshots for 14, so an account is fully gone from everything we keep about
60 days after it was deleted (30 days of grace, then up to 30 days in the
oldest dump). Restoring a backup brings purged accounts back: after a
restore, run the purge again, and check `account_audit` for `purged` entries
newer than the backup, whose accounts must be deleted again by hand
(`delete from "user" where id = '<id>'`).

## Notifications

Routine reminders are sent as push notifications. The app checks for due
reminders every minute. Reminders more than 30 minutes late are dropped. Users
turn them on per device under Profile → Notifications. On iPhone the app must
be added to the Home Screen first. When a browser gives a device a new push
address, the service worker and the app (on each load) move the saved device
over to it.

One-time setup (changing the keys later turns notifications off on every device until people turn them on again):

```sh
npx web-push generate-vapid-keys
fly secrets set -a 1stplate VAPID_PUBLIC_KEY=<public> VAPID_PRIVATE_KEY=<private>
```

## Plans and licence keys

Accounts are on Free, Pro or Athlete (see [data-model.md](data-model.md#plans)).
`HOSTED_PLANS=1` makes this instance enforce the per-plan limits; self-hosted
and desktop copies leave it unset and have no limits. Until billing exists,
plans are set by hand: in the admin area, **Manage** on an account, then
**Change plan** (with an optional end date and a note such as "Beta
tester"). The account moves back to Free when the end date passes. Every
change is in the account log.

**Issue key** on the same panel signs a licence key for that person's
desktop or self-hosted copy, which they paste under Profile, Plan. Keys
can't be revoked, so issue short ones (90 days) during testing. Issuing is
logged; the key itself is shown once and not stored on this instance.

The signing key is an Ed25519 private key. Its public half is built into the
app (`apps/web/src/server/license.ts`). It was generated at
`~/.config/1stplate/license-signing-key.pem` on the owner's machine and
belongs in the password manager. Anyone holding it can mint keys.

One-time setup:

```sh
fly secrets set -a 1stplate HOSTED_PLANS=1 LICENSE_SIGNING_KEY="$(cat ~/.config/1stplate/license-signing-key.pem)"
```

To rotate it: generate a new key (`openssl genpkey -algorithm ed25519`),
put its public half (`openssl pkey -in <file> -pubout`) in `license.ts`,
release, then set the secret. Keys signed with the old one stop working in
copies that update, so reissue them.

## Progress photos

Hosted photos live in a Tigris bucket. `fly storage create -a 1stplate` made
it and set `BUCKET_NAME` and the `AWS_*` secrets the app reads. Desktop and
self-hosted copies store photos locally (`MEDIA_DIR`).

Uploads aren't scanned yet. A CSAM scanner (`apps/web/src/server/media-scan.ts`)
needs an approved provider and NCMEC registration; that's on the backlog.
Once it's wired in, set `MEDIA_SCAN_REQUIRED = "1"` in `fly.toml` and mention
scanning in the privacy policy.

Takedowns: admin area, **Manage** on the account, **Progress photos**.
**Remove** hides a photo from its owner with a reason. **Quarantine** is for
suspected illegal content: preserved, shown to nobody, account held. Report
suspected CSAM to NCMEC's CyberTipline. Every view and action is logged.

If the purge logs that an account's files could not be deleted, remove the
`<userId>/` prefix from the bucket by hand.

## Lift reviews

Elite lifts show as unverified until the lifter sends a video and the admin
approves it. Pending videos are at the top of the admin home page. Rejecting
needs a note, which the lifter sees. The video is deleted after the verdict.
On a self-hosted copy the admin (the first account) reviews.

To refresh the standards, download OpenPowerlifting's bulk CSV and run
`node packages/db/scripts/strength-standards.ts <csv>`. It rewrites
`packages/db/seed/strength-standards.json` and prints sample thresholds to
check before committing.

## Backups

Two independent copies, both free at the current size:

| | Fly volume snapshots | Nightly dump (GitHub Actions) |
|---|---|---|
| What | Whole `pg_data` volume, daily | `pg_dump` of the `firstplate` database at 10:17 UTC |
| Kept | 14 days | 30 days, as encrypted workflow artifacts |
| Lives | Fly, beside the database | GitHub, away from Fly |
| Checked | No | Every run restores the dump into a scratch Postgres and fails if there are no accounts |
| Free because | Fly's first 10 GB of snapshot storage each month is free; we use about 0.1 GB | Inside the free Actions minutes and 500 MB artifact storage; with GitHub's default $0 spending limit, going over fails the job instead of billing |

The workflow is `.github/workflows/db-backup.yml`. It needs:

| Name | Kind | What |
|---|---|---|
| `FLY_BACKUP_TOKEN` | secret | Deploy token for `1stplate-db` only (`fly tokens create deploy -a 1stplate-db`), used to open a `fly proxy` |
| `BACKUP_DB_PASSWORD` | secret | Password of the `backup` role |
| `BACKUP_AGE_RECIPIENT` | variable | age public key the dumps are encrypted to. If it is unset, the job is skipped, so forks don't run it |

The private key that decrypts the dumps is **not** in GitHub or Fly. It was
generated at `~/.config/1stplate/backup-age-key.txt` on the owner's machine
and belongs in the password manager. Without it the dumps are useless.

Check the latest runs (a failed run shows in the Actions tab and in GitHub's
notification email):

```sh
gh run list -R 1stplate/1stplate --workflow db-backup.yml
```

### Restore from a nightly dump

Needs `age`, a Postgres 18 client (`brew install age postgresql@18`) and the private key.

```sh
gh run download <run-id> -R 1stplate/1stplate -D backup
age -d -i ~/.config/1stplate/backup-age-key.txt -o db.dump backup/*/*.dump.age
pg_restore -l db.dump | head          # look before you leap
```

To put it back into production, which **replaces the live data**:

```sh
fly ssh console -a 1stplate-db -C 'printenv OPERATOR_PASSWORD'   # password of the postgres user
fly proxy 15432:5432 -a 1stplate-db                              # in another terminal
pg_restore -h localhost -p 15432 -U postgres -d firstplate \
  --clean --if-exists --no-owner --no-acl --role=firstplate --single-transaction db.dump
```

`--role=firstplate` keeps the app's user as owner of the restored tables;
without it the app loses access. `--single-transaction` means a failed
restore changes nothing. To restore one table or one account instead,
restore into a scratch database (`docker run -p 5433:5432 -e POSTGRES_PASSWORD=x postgres:18`)
and copy the rows across.

### Restore from a volume snapshot

For when the database machine or its volume is lost. This builds a new
Postgres app from a snapshot. The new machine costs a few cents a day while
it runs, so destroy whichever one you stop using.

```sh
fly volumes list -a 1stplate-db
fly volumes snapshots list <volume-id> -a 1stplate-db
fly postgres create -n 1stplate-db-restore -r lax --snapshot-id <snapshot-id> \
  --initial-cluster-size 1 --vm-size shared-cpu-1x --volume-size 1
```

Then either dump from it and restore into `1stplate-db` as above, or point
the app at it (`fly postgres attach`, then update `DATABASE_URL`).

### Rotating credentials

- Backup role password: `ALTER ROLE backup PASSWORD '...'` as `postgres`, then `gh secret set BACKUP_DB_PASSWORD`.
- Fly token: `fly tokens list -a 1stplate-db`, revoke `github-backups`, create a new one, `gh secret set FLY_BACKUP_TOKEN`.
- `BETTER_AUTH_SECRET`: also encrypts the OAuth signing keys in `jwks` and people's own AI keys. After changing it, delete the `jwks` rows so new keys are made; connected AI apps may need to connect again, and people enter their AI keys again.
- Encryption key: `age-keygen`, update `BACKUP_AGE_RECIPIENT`. Keep the old private key until the last dump made with it has expired (30 days).

## Known gaps

- The Postgres superuser password shown at creation was not saved. The app
  has its own credentials. To get a superuser shell, use
  `fly ssh console -a 1stplate-db`.
- `fly postgres connect` is interactive; do not pipe SQL into it from a
  script, it hangs.
- Sign-up is open to anyone with the URL.
- The database VM has 512 MB. At 256 MB it ran out of memory and stopped
  answering (2026-11-28).
- Admin access goes by email. With email set up, an account can't sign in
  until its address is confirmed, so nobody else can claim `ADMIN_EMAIL`.
  Without it, that is safe only while the `ADMIN_EMAIL` account exists,
  because emails are unique. Either way, do not delete that account or
  change its email without changing the secret too. (The profile page
  refuses to delete the admin account.)
- An account kept past its grace period by a legal hold still holds its
  email address, so nobody can sign up with that address until the hold is
  lifted and the account purged. Sign-in, password reset and sign-up treat
  the address as if no account existed.
