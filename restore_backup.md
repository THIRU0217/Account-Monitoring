# Restoring a database backup (disaster recovery)

Daily backups are saved in the `backups` folder as `mas-YYYY-MM-DD.sql.gz`.

```
docker compose stop api
gunzip -c backups/mas-2026-12-18.sql.gz | docker compose exec -T db psql -U mas -d mas_accounts
docker compose start api
```
If the target database already has data, first recreate it:
`docker compose exec db psql -U mas -d postgres -c "drop database mas_accounts" -c "create database mas_accounts owner mas"`
