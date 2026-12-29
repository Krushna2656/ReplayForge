CREATE TABLE IF NOT EXISTS scenarios (
    id text PRIMARY KEY,
    name text NOT NULL,
    version integer NOT NULL DEFAULT 1,
    definition jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS scenario_versions (
    scenario_id text NOT NULL REFERENCES scenarios (id),
    version integer NOT NULL,
    definition jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (scenario_id, version)
);

CREATE TABLE IF NOT EXISTS runs (
    id uuid PRIMARY KEY,
    sandbox text NOT NULL DEFAULT 'report-lab' CHECK (sandbox = 'report-lab'),
    scenario_id text NOT NULL REFERENCES scenarios (id),
    scenario_version integer NOT NULL,
    snapshot jsonb NOT NULL,
    status text NOT NULL CHECK (
        status IN (
            'queued',
            'running',
            'cancelling',
            'completed',
            'cancelled',
            'interrupted',
            'error'
        )
    ),
    verdict text NOT NULL DEFAULT 'unavailable' CHECK (
        verdict IN (
            'passed',
            'failed',
            'unavailable'
        )
    ),
    cancel_requested boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    finished_at timestamptz,
    heartbeat_at timestamptz,
    report jsonb,
    error text
);

CREATE UNIQUE INDEX IF NOT EXISTS one_active_sandbox ON runs (sandbox)
WHERE
    status IN (
        'queued',
        'running',
        'cancelling'
    );

CREATE INDEX IF NOT EXISTS runs_recent ON runs (created_at DESC);

CREATE TABLE IF NOT EXISTS events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id uuid NOT NULL REFERENCES runs (id),
    at timestamptz NOT NULL DEFAULT now(),
    kind text NOT NULL,
    message text NOT NULL,
    data jsonb NOT NULL DEFAULT '{}',
    trace_id text,
    span_id text
);

CREATE INDEX IF NOT EXISTS events_run_order ON events (run_id, id);

CREATE TABLE IF NOT EXISTS attempts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id uuid NOT NULL REFERENCES runs (id),
    request_id text NOT NULL,
    attempt integer NOT NULL,
    at timestamptz NOT NULL DEFAULT now(),
    latency_ms double precision NOT NULL,
    status integer,
    error text,
    accepted boolean NOT NULL,
    UNIQUE (run_id, request_id, attempt)
);

CREATE TABLE IF NOT EXISTS runner_readiness (
    id text PRIMARY KEY,
    heartbeat timestamptz NOT NULL,
    state text NOT NULL,
    detail text NOT NULL
);