# Product usage data and diagnostics

Combraton sends no usage events, no crash reports and no feedback. There is nothing to switch off.

Settings that would switch it off, such as `COMBRATON_TELEMETRY_ENABLED=false`, `DO_NOT_TRACK=1` and `"telemetry": false` in a [managed policy](./managed-policy.md#other-capabilities), are still accepted.

## Export diagnostics to your own OpenTelemetry receiver

Open **Settings → Maintenance → Diagnostics** (per environment) and enter OTLP HTTP endpoints (e.g. `http://localhost:4318/v1/traces`), save, and restart the server. Use **Test** to verify connectivity.

`COMBRATON_OTLP_*_URL` and standard `OTEL_EXPORTER_OTLP_*` env vars override saved settings (use `COMBRATON_OTLP_HEADERS` / `COMBRATON_OTLP_PROTOCOL=http/protobuf` or the standard `OTEL_EXPORTER_OTLP_*` equivalents for auth and protobuf). Saved endpoints are sent without headers (neither `COMBRATON_OTLP_HEADERS` nor `OTEL_EXPORTER_OTLP_*HEADERS`). For a collector that needs auth headers, set its endpoint with `COMBRATON_OTLP_*_URL` plus `COMBRATON_OTLP_HEADERS`, or with `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT` plus the matching `OTEL_EXPORTER_OTLP_[<SIGNAL>_]HEADERS`.
