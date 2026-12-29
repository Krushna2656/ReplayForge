# Limitations

- One isolated synthetic report lab, one active experiment; no production target, arbitrary URL, arbitrary code execution, public SaaS or billing.
- Toxiproxy only affects the predefined synthetic dependency path. Four supported scenario types; no distributed scheduling replay, external effects, or general resilience claims.
- Workload and timing vary with local CPU and scheduling. Observation cutoff can retain pending work; missing metrics are unavailable, not zero.
- Database idempotency only covers this sample's transactional persisted outputs; external payment/email/API effects would need their own designs.
- Local browser/UI checks do not guarantee security compliance. No production identity layer; only bind on loopback. Do not expose sample, control, proxy or PostgreSQL to untrusted networks.
- Demo credentials are intentionally disposable. Protect/change secrets, add auth, TLS, quotas, audit retention, migrations and operational reviews before any different deployment.
- Default telemetry uses console spans with durable correlation IDs. Optional collector/viewer delivery requires validation. No AI root-cause claim.
- Embedded PostgreSQL npm wrapper is beta-tagged distribution of actual PostgreSQL 17; Compose uses the PostgreSQL image. Docker availability and collector verification are listed in VERIFICATION.
