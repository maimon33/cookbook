#!/usr/bin/env bash
# Runs on the maimons-infra host via SSM (maimons-infra deploy-service.yml, "simple" mode):
#   IMAGE_TAG=<sha> ./deploy.sh   (next to docker-compose.prod.yml, both fetched from s3://maimons-infra/cookbook/)
set -euo pipefail

SERVICE=cookbook
PORT=3005
AWS_REGION=eu-central-1
ECR_REGISTRY=236565801201.dkr.ecr.eu-central-1.amazonaws.com
SECRETS_FILE=/opt/cookbook/secrets.env
SECRET_ID=/platform/prod/cookbook/runtime
: "${IMAGE_TAG:?IMAGE_TAG is not set}"
export ECR_REGISTRY IMAGE_TAG

used=$(df --output=pcent / | tail -1 | tr -dc '0-9')
[ "$used" -lt 95 ] || { echo "ERROR: root disk is ${used}% full" >&2; exit 1; }

echo "→ $SERVICE $IMAGE_TAG"
# All runtime settings (API keys and config) live in Secrets Manager as one JSON object; written to a root-only env file on every deploy.
if secret=$(aws secretsmanager get-secret-value --region "$AWS_REGION" --secret-id "$SECRET_ID" --query SecretString --output text 2>/dev/null); then
  (umask 077 && echo "$secret" | jq -r 'to_entries[] | "\(.key)=\(.value)"' > "$SECRETS_FILE.tmp") && mv "$SECRETS_FILE.tmp" "$SECRETS_FILE"
  echo "→ loaded $(wc -l < "$SECRETS_FILE") keys from $SECRET_ID"
else
  [ -s "$SECRETS_FILE" ] || { echo "ERROR: $SECRET_ID not readable and no previous $SECRETS_FILE" >&2; exit 1; }
  echo "⚠ $SECRET_ID not readable; keeping the existing $SECRETS_FILE" >&2
fi
aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$ECR_REGISTRY" >/dev/null
docker pull "$ECR_REGISTRY/$SERVICE:$IMAGE_TAG"

previous=$(docker inspect --format '{{.Config.Image}}' "$SERVICE" 2>/dev/null || true)
docker compose -f docker-compose.prod.yml up -d --force-recreate "$SERVICE"

for _ in $(seq 1 30); do
  if curl -sf "http://127.0.0.1:$PORT/healthz" >/dev/null; then
    echo "✓ $SERVICE healthy ($IMAGE_TAG)"
    exit 0
  fi
  sleep 2
done

echo "✗ health check failed" >&2
docker logs --tail 50 "$SERVICE" >&2 || true
if [ -n "$previous" ]; then
  echo "→ rolling back to $previous" >&2
  IMAGE_TAG="${previous##*:}" docker compose -f docker-compose.prod.yml up -d --force-recreate "$SERVICE"
fi
exit 1
