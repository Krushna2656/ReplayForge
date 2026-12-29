# Recruiter-friendly evidence walkthrough

1. Open Environment / guide; show readiness (real DBs, API, proxy, runner).
2. Overview → Run healthy baseline. Inspect accounting: each accepted logical job gets a single output, completed status and passed assertions.
3. Scenarios → Crash after commit → Run buggy. Inspect timeline: durable output committed, crash barrier consumed, worker process exits with 73, worker restarted, lease recovered, second output inserted, acknowledgement. Open the uniqueness assertion; read both persisted output IDs for the designated request.
4. In the same run, click Rerun fixed. The copied snapshot preserves the same seed, workload, fault and designated request. Inspect recovery, ledger hit and no duplicate output. Fixed mode should pass.
5. Compare buggy baseline and fixed candidate. Check compatibility; compare real record counts and metric sample sizes. Export JSON or Markdown.
6. Run dependency latency and connection interruption to observe actual Toxiproxy activation and verified cleanup. Cancel an active run to see unavailable verdict and partial evidence.
7. Show evidence artifacts in the repository rather than claiming a universal guarantee.

## Interview framing

ReplayForge is a controlled fault lab that demonstrates why durable queue retries alone do not provide exactly-once effects. The buggy path commits an output before acknowledgement; a process crash causes the same logical operation to execute again. The fix is a transactional unique ledger with lease-checked acknowledgement. The verifier independently checks database records. Explain your own contribution honestly, including use of AI-assisted implementation and which experiments you personally reproduced.
Resume suggestion (fill measured values only after local verification): “Built a TypeScript/PostgreSQL reliability lab with fault injection, immutable run evidence and idempotency assertions; demonstrated [buggy duplicate count] → [fixed duplicate count] under a post-commit worker crash.”
