#!/bin/bash
# Backend healthcheck — port 3000, no kill-on-fail.
# Reason: previous version (port 5000 + kill SIGTERM) silently killed the HTTP listener
# when the check failed, leaving the container "running" but unresponsive.

endpoint="http://localhost:3000/learn-pro/v1/health/live"

if curl -fsS --max-time 3 "$endpoint" > /dev/null; then
    exit 0
else
    exit 1
fi
