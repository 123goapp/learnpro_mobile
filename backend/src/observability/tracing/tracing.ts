export function initTracing() {
  const enabled = process.env.OTEL_ENABLED === 'true';
  if (!enabled) {
    return;
  }

  // Placeholder bootstrap for OpenTelemetry runtime init.
  // Set OTEL_ENABLED=true and configure OTEL_EXPORTER_OTLP_ENDPOINT, OTEL_SERVICE_NAME.
  // This file is intentionally dependency-light to avoid runtime break when OTel packages are not installed yet.
  // Full SDK wiring can be enabled in next phase by adding @opentelemetry/sdk-node and instrumentations.
}
