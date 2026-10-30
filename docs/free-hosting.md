# Free hosting foundation

`render.yaml` declares one free Docker web service. `infrastructure/Dockerfile`
builds the team frontend and Python API together. Only the API role is enabled by
default. `python -m daftar_worker.hosted --roles api,planning,source --migrate`
also supervises the selected real queue workers; a requested worker exiting stops
the service. Shutdown signals reach each process group. Migrations run before
startup, and unknown API routes never fall back to successful HTML pages.

The dedicated Neon project `daftar-team` is on the Free plan. Its database is
separate from Recall and from the local workspace. Creating that empty project
does not migrate local workspaces, sessions, GitHub grants or provider credentials.
Keep database connection strings and every `DAFTAR_*` secret on the server.

For headless hosting, `DAFTAR_RUNTIME_CREDENTIAL_BACKEND=encrypted_database`
requires a Fernet key in `DAFTAR_RUNTIME_PROVIDER_TOKEN_KEY`. Credentials are
encrypted and bound to an account ID. The existing local default is OS keyring;
there is no automatic transfer. Hosted provider onboarding still needs an
explicit authorized connection flow; configuring the storage backend alone does
not connect an account. Losing the vault key requires reconnecting accounts.

Free Render web services sleep while idle. They cannot guarantee continuous
background work, and this Blueprint does not create a paid background worker.
Local Docker verification needs a separately running trusted worker; this image
does not expose Docker or enable nested privileged execution. Cloud verification
requires a configured supported sandbox and explicit source-sharing consent.

Deployment is incomplete until the image builds, protected environment settings
are supplied, the schema is initialized, provider/GitHub connections are made for
the deployment, and a real signed-in mission passes end to end. Two simultaneous
team accounts and restart recovery also need a hosted rehearsal. Do not describe
the prepared Blueprint or empty database as an always-on autonomous deployment.
