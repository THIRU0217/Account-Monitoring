# Deploying MAS Accounts on a Linux server with HTTPS

Result: the app at **https://mas.cloudpointsolution.com**, with a certificate that is issued and renewed automatically.

```
Internet ──443/80──▶ Caddy (HTTPS) ──▶ api (FastAPI + UI) ──▶ db (PostgreSQL)
                                                  backup container ──▶ ./backups (daily)
```

Only Caddy is open to the internet. The api and the database cannot be reached from outside.

You need a fresh Ubuntu 22.04 or 24.04 server (KVM VPS) with root access, and control of the DNS for `cloudpointsolution.com`.
Run the commands below on the server as `root` unless a step says otherwise.

## 1. Point the domain at the server

At the place that hosts the DNS for `cloudpointsolution.com`, add:

| Type | Name | Value | TTL |
|---|---|---|---|
| A | `mas` | the server's public IPv4 address | 300 |

Do this **before** starting the app. Caddy asks Let's Encrypt for the certificate on first start, and that fails if the name does not point here yet.

Check from your own computer (it can take a few minutes to spread):

```
nslookup mas.cloudpointsolution.com
ping mas.cloudpointsolution.com
```
Both must show the server's IP. (`ping` may get no reply if the provider blocks it. The IP shown is what matters.)

## 2. Install Docker Engine and the compose plugin

This follows Docker's official apt repository instructions.

```
apt-get update
apt-get install -y ca-certificates curl
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" > /etc/apt/sources.list.d/docker.list

apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

Check it:
```
docker --version
docker compose version
```

## 3. Firewall (ufw): allow only 22, 80 and 443

Allow SSH **first**, or you lock yourself out.

```
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
ufw status
```
If your provider also has a firewall in its control panel, open the same three ports there.

## 4. Put the project on the server

Either clone it:
```
apt-get install -y git
git clone <your-repository-url> /opt/mas-accounts
```
or upload it from your computer (run this on your computer, not the server):
```
rsync -av --exclude node_modules --exclude .venv --exclude backups --exclude .env ./mas-accounts/ root@SERVER_IP:/opt/mas-accounts/
```
Then:
```
cd /opt/mas-accounts
```

## 5. Configure `.env`

```
cp .env.example .env
nano .env
```
Set these four values:

| Setting | What to put |
|---|---|
| `DB_PASSWORD` | A long password for the database. Use only letters and digits, because it is placed inside a connection URL. For example: `openssl rand -hex 24` |
| `JWT_SECRET` | A long random string. Create one with `python3 -c "import secrets;print(secrets.token_urlsafe(48))"` |
| `ADMIN_PASSWORD` | The first admin password. You change it at first login. |
| `DOMAIN` | `mas.cloudpointsolution.com` |

Keep `.env` private. It is not part of the repository.

Two things to know:
- `DB_PASSWORD` and `ADMIN_PASSWORD` are used **only the first time** the database is created. Changing them in `.env` later does not change the database or the admin login.
- Keep `JWT_SECRET` the same afterwards, or everyone is signed out.

## 6. Start

```
docker compose up -d --build
```
The first build takes a few minutes. Then check:

```
docker compose ps
docker compose logs caddy
```
`db`, `api`, `caddy` and `backup` should be `Up` (`db` shows `healthy`). In the Caddy log, look for a line saying the certificate was obtained (`certificate obtained successfully`). Then open https://mas.cloudpointsolution.com.

## 7. First login

Sign in as `admin` with the `ADMIN_PASSWORD` you set. The app asks you to choose a new password straight away. After that, add your staff in **Settings → Team & logins**.

## Updating the app later

```
cd /opt/mas-accounts
git pull                          # or upload the new files again with rsync
docker compose up -d --build
```
Your data is kept in Docker volumes and is not touched by an update.
**Never run `docker compose down -v`.** The `-v` deletes the database.

## Backups

- The `backup` container writes a compressed dump every day to `/opt/mas-accounts/backups/mas-YYYY-MM-DD.sql.gz` and keeps 30 days.
- These files are on the same server, so they do not protect you if the server is lost. **Copy them to another computer regularly.** From your own computer:

  ```
  rsync -avz root@SERVER_IP:/opt/mas-accounts/backups/ ~/mas-backups/
  ```
  or just one file:
  ```
  scp root@SERVER_IP:/opt/mas-accounts/backups/mas-2026-12-18.sql.gz ~/mas-backups/
  ```
  To do it automatically every night on a Linux or Mac computer, add this line with `crontab -e`:
  ```
  30 2 * * * rsync -az root@SERVER_IP:/opt/mas-accounts/backups/ ~/mas-backups/
  ```
- Also download the JSON backup now and then from **Settings → Data · backup & restore**.
- To restore, follow [restore_backup.md](restore_backup.md).

## Troubleshooting

**Where to read logs**
```
docker compose logs caddy        # certificate and web traffic
docker compose logs api          # the application
docker compose logs db           # the database
docker compose logs -f --tail 100 api     # follow live; Ctrl+C to stop
```

**The browser says the connection is not secure, or no certificate is issued**
1. Run `docker compose logs caddy` and read the errors.
2. DNS not pointing yet: `nslookup mas.cloudpointsolution.com` must show this server's IP. Wait and retry if it does not.
3. Ports 80 or 443 blocked: check `ufw status`, and the firewall in your provider's control panel. Let's Encrypt must reach the server on port 80/443 from the internet.
4. Something else already uses port 80 or 443 (for example a leftover web server): `ss -tlnp | grep -E ':80|:443'`.
5. After fixing, run `docker compose restart caddy`. Let's Encrypt allows only a few failed attempts per hour, so wait a little between tries.

**502 Bad Gateway from Caddy**
The api container is not running or not ready.
```
docker compose ps
docker compose logs --tail 100 api
```
Common causes: a wrong value in `.env` (the api stops if `JWT_SECRET` or `ADMIN_PASSWORD` is empty), or the database is not healthy yet. Fix `.env`, then `docker compose up -d`.

**Login says "Wrong username or password" for the admin**
`ADMIN_PASSWORD` is only used on the very first start. If the password was lost, ask whoever maintains the app to reset it.

**Docker commands say "permission denied"**
Run them as `root`, or add your user to the `docker` group.
