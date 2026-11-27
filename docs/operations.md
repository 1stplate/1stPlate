# Operations: the hosted instance

## What runs where

| Thing | Value |
|---|---|
| URL | https://app.1stplate.com (custom domain, Fly-issued certificate); also https://1stplate.fly.dev |
| Fly organisation | `1stplate` |
| App | `1stplate`: one shared-cpu machine, 512 MB, region `lax` |
| Database | `1stplate-db`: unmanaged Fly Postgres, 1 GB volume, region `lax` |
| Database name and user | `firstplate` (Fly's attach command rejects names that start with a digit) |
| Secrets on the app | `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `ADMIN_EMAIL`, `ADMIN_URL` |
| Admin area | https://admin.1stplate.com (see below) |

The app machine stops when idle and starts on the next request, so the first
load after a quiet period takes a few seconds. Migrations and the built-in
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

## Known gaps

- No database backups are configured.
- The Postgres superuser password shown at creation was not saved. The app
  has its own credentials. To get a superuser shell, use
  `fly ssh console -a 1stplate-db`.
- `fly postgres connect` is interactive; do not pipe SQL into it from a
  script, it hangs.
- Sign-up is open to anyone with the URL.
- Admin access goes by email, and email addresses are not verified. That is
  safe only while the `ADMIN_EMAIL` account exists, because emails are
  unique. Do not delete that account or change its email without changing
  the secret too.
