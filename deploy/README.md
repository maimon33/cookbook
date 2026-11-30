# Deploy: GitHub → maimons-infra host (Frankfurt)

Push to `main` → `.github/workflows/deploy.yml`:

1. Runs the tests, builds the `prod` image and smoke-tests it.
2. Pushes the image to ECR as `cookbook:<sha>` and `:latest`.
3. Uploads `deploy.sh` and `docker-compose.prod.yml` to `s3://maimons-infra/cookbook/`.
4. Triggers `maimons-infra`'s `deploy-service.yml`. That workflow runs `deploy.sh` on the host over SSM.
   - The host is found through its `Services` tag.
   - `deploy.sh` pulls the image, recreates the container and waits for `/healthz`.
   - If the health check fails, it rolls back to the previous image.

| | |
|---|---|
| URL | https://cookbook.maimons.dev (shared Cloudflare tunnel → `127.0.0.1:3005`) |
| Host | `i-0103a5cecf6618658` (eu-central-1). Host networking, so the container can use the instance role. |
| Data | `s3://maimons-cookbook-data/data/` (private, versioned) |
| Auth | Cloudflare Access app on `cookbook.maimons.dev/api*` only. The rest of the site is public. |
| Secrets | `/opt/cookbook/.env` on the host (not in git, not in Secrets Manager) |

## One-time setup

1. **Infra (maimons-infra).** The cookbook entries are in:
   - `environments/prod/local.auto.tfvars`
   - `environments/prod/cookbook.tf`
   - the GitHub allow-list in `modules/identity/main.tf`

   Apply **only the cookbook targets**. A full apply also carries unrelated drift, including resizing the host.
   If the bucket already exists outside Terraform, import it first:
   ```sh
   cd environments/prod
   terraform import aws_s3_bucket.cookbook maimons-cookbook-data
   terraform import aws_s3_bucket_public_access_block.cookbook maimons-cookbook-data
   terraform import aws_s3_bucket_versioning.cookbook maimons-cookbook-data
   ```
   ```sh
   terraform apply \
     -target=aws_s3_bucket.cookbook -target=aws_s3_bucket_public_access_block.cookbook \
     -target=aws_s3_bucket_versioning.cookbook -target=aws_iam_role_policy.cookbook_data \
     '-target=module.data.aws_ecr_repository.service["cookbook"]' '-target=module.data.aws_ecr_lifecycle_policy.service["cookbook"]' \
     '-target=module.cloudflare.cloudflare_dns_record.site["cookbook"]' \
     '-target=module.cloudflare.cloudflare_zero_trust_access_application.site["cookbook"]' \
     -target=module.cloudflare_tunnel.cloudflare_zero_trust_tunnel_cloudflared_config.platform \
     '-target=module.identity.aws_iam_role.github_ssm[0]'
   ```
   Expected: 8 to add, 2 to change, 0 to destroy. The tunnel change also drops the dead `monitor.maimons.dev` route; nothing listens on `:3000`.

   Add `cookbook` to the host's `Services` tag. `deploy-service.yml` uses that tag to find the host. Terraform would set it too, but only together with the instance resize:
   ```sh
   aws ec2 create-tags --resources i-0103a5cecf6618658 \
     --tags '[{"Key":"Services","Value":"mosar,notes,dmarcer,cookbook"}]'
   ```

2. **Seed the bucket:**
   ```sh
   BUCKET=maimons-cookbook-data ./deploy/seed-s3.sh
   ```

3. **Host env file**, readable by root only:
   ```sh
   aws ssm start-session --target i-0103a5cecf6618658
   sudo install -d -m 700 /opt/cookbook
   sudo install -m 600 /dev/null /opt/cookbook/.env
   sudoedit /opt/cookbook/.env
   ```
   Contents:
   ```
   ADMIN_EMAILS=you@example.com
   ACCESS_TEAM_DOMAIN=https://<team>.cloudflareaccess.com
   ACCESS_AUD=<AUD tag of the "cookbook /api" Access app>
   ANTHROPIC_API_KEY=sk-ant-...
   AI_FREE_PROVIDER=anthropic
   AI_FREE_MODEL=claude-haiku-5-5
   AI_PREMIUM_PROVIDER=anthropic
   AI_PREMIUM_MODEL=claude-sonnet-5-5
   ```
   Port, storage, bucket and region are set in `docker-compose.prod.yml`.

4. **GitHub.** Create `maimon33/cookbook`. That name is the one on the AWS role's allow-list. Then add the repo secret `DEPLOY_TOKEN`: a token that can dispatch workflows in `maimon33/maimons-infra`, the same one mosar uses.

## Operating

- Logs: `aws ssm start-session --target i-0103a5cecf6618658`, then `docker logs -f cookbook`.
- Redeploy any image: in maimons-infra, run Actions → Deploy Service with `service_name=cookbook` and `image_tag=<sha>`.
- `docker-compose.ec2.yml` is the older stand-alone setup (its own tunnel, `.env` in the repo folder). It isn't used on the shared host.
