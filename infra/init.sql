CREATE ROLE rf_control LOGIN PASSWORD 'rf_control_dev';

CREATE ROLE rf_sample LOGIN PASSWORD 'rf_sample_dev';

CREATE ROLE rf_observer LOGIN PASSWORD 'rf_observer_dev';

CREATE DATABASE replayforge_control OWNER rf_control;

CREATE DATABASE replayforge_sample OWNER rf_sample;

REVOKE CONNECT ON DATABASE replayforge_control FROM PUBLIC;

REVOKE CONNECT ON DATABASE replayforge_sample FROM PUBLIC;

GRANT CONNECT ON DATABASE replayforge_control TO rf_control;

GRANT CONNECT ON DATABASE replayforge_sample TO rf_sample,
rf_observer;

\connect replayforge_sample
GRANT USAGE ON SCHEMA public TO rf_observer;

ALTER DEFAULT PRIVILEGES FOR ROLE rf_sample IN SCHEMA public
GRANT
SELECT ON TABLES TO rf_observer;