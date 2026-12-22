\getenv grafana_password GRAFANA_DB_PASSWORD
SELECT format('CREATE ROLE niagara_grafana LOGIN PASSWORD %L', :'grafana_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='niagara_grafana') \gexec
SELECT format('ALTER ROLE niagara_grafana PASSWORD %L', :'grafana_password') \gexec
ALTER ROLE niagara_grafana SET default_transaction_read_only=on;
ALTER ROLE niagara_grafana SET statement_timeout='15s';
GRANT CONNECT ON DATABASE niagara TO niagara_grafana;
GRANT USAGE ON SCHEMA public TO niagara_grafana;
GRANT SELECT ON observation, signal, state_event TO niagara_grafana;
