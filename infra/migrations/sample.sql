CREATE TABLE IF NOT EXISTS sample_runs (
    id uuid PRIMARY KEY,
    mode text NOT NULL CHECK (mode IN ('buggy', 'fixed')),
    fail_request text,
    fail_consumed boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jobs (
    id uuid PRIMARY KEY,
    run_id uuid NOT NULL REFERENCES sample_runs (id),
    request_id text NOT NULL,
    payload jsonb NOT NULL,
    payload_hash text NOT NULL,
    state text NOT NULL DEFAULT 'pending' CHECK (
        state IN (
            'pending',
            'working',
            'completed',
            'failed'
        )
    ),
    attempts integer NOT NULL DEFAULT 0,
    max_attempts integer NOT NULL DEFAULT 6,
    lease_id uuid,
    lease_until timestamptz,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    accepted_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    last_error text,
    UNIQUE (run_id, request_id)
);

CREATE INDEX IF NOT EXISTS jobs_claim ON jobs (
    run_id,
    state,
    next_attempt_at,
    lease_until
);

CREATE TABLE IF NOT EXISTS outputs (
    id uuid PRIMARY KEY,
    run_id uuid NOT NULL REFERENCES sample_runs (id),
    job_id uuid NOT NULL REFERENCES jobs (id),
    request_id text NOT NULL,
    result jsonb NOT NULL,
    committed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS outputs_run_request ON outputs (run_id, request_id);

CREATE TABLE IF NOT EXISTS operation_ledger (
    run_id uuid NOT NULL REFERENCES sample_runs (id),
    request_id text NOT NULL,
    job_id uuid NOT NULL REFERENCES jobs (id),
    output_id uuid NOT NULL REFERENCES outputs (id) DEFERRABLE INITIALLY DEFERRED,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (run_id, request_id)
);

CREATE TABLE IF NOT EXISTS sample_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id uuid NOT NULL REFERENCES sample_runs (id),
    job_id uuid REFERENCES jobs (id),
    request_id text,
    at timestamptz NOT NULL DEFAULT now(),
    kind text NOT NULL,
    message text NOT NULL,
    data jsonb NOT NULL DEFAULT '{}',
    trace_id text,
    span_id text
);

CREATE INDEX IF NOT EXISTS sample_events_run ON sample_events (run_id, id);

CREATE TABLE IF NOT EXISTS dependency_attempts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id uuid NOT NULL REFERENCES sample_runs (id),
    job_id uuid NOT NULL REFERENCES jobs (id),
    at timestamptz NOT NULL DEFAULT now(),
    latency_ms double precision NOT NULL,
    ok boolean NOT NULL,
    error text
);