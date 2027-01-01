# NWS forecast snapshot collector

This collector stores compact hourly forecast rows for later NWS-versus-local accuracy scoring. It needs no Weather Underground calls.

Deployment sequence:
1. Apply migration 010.
2. Deploy Edge Function collect-nws with JWT verification disabled.
3. Set CRON_SECRET to the existing ingest-wu secret (do not put the value in GitHub).
4. Add a five-minute pg_cron job that invokes collect-nws with x-cron-secret retrieved from Vault.
5. Verify at least two successful runs and the table's row count before relying on the archive.

Storage and retention:
- One forecast cycle stores about 150 valid-hour rows; unique issued_at + valid_at prevents duplicate retries.
- Do not add a delete policy/job until NAS archival is operational and verified.
- Keep this table private; the dashboard does not read it.
- The current observation prune is untouched.
