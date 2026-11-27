# AWS EC2 deployment

The `main` branch workflow runs the backend tests and builds the frontend. On a
push to `main`, it builds and publishes both Docker images to GitHub Container
Registry (GHCR), then connects to the configured EC2 instance over SSH and
restarts the Compose services.

## 1. Create an EC2 instance

1. In AWS, launch an Ubuntu Server 24.04 LTS instance in your preferred region.
   Check the AWS Free Tier offer for your account and region before choosing an
   instance type; eligibility and included usage change over time. A small
   instance may run out of memory with PostgreSQL, the API, and Next.js running
   together. Monitor memory and upgrade if needed.
2. Create or select an SSH key pair and download its private key. Keep it
   private.
3. Configure the instance security group:
   - SSH (TCP 22) from your own IP address only.
   - TCP 3000 and 8000 from the clients that need to access the application.
     For a public demo, these can be `0.0.0.0/0`; restrict them when possible.
   - Do not open PostgreSQL port 5432. The database is only reachable by the
     other Compose services.
4. Allocate a stable public IP if your deployment needs a persistent address.
   AWS may charge for public IPv4 addresses or usage not covered by your offer.

This setup serves the frontend on port 3000 and the API on port 8000 over
HTTP. For a public production service, put a TLS-enabled reverse proxy and a
domain name in front of them, and restrict direct access to these ports.

## 2. Install Docker on the instance

Connect to the instance as `ubuntu`, then install Docker Engine and its Compose
plugin from Docker's Ubuntu repository:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io \
  docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker ubuntu
```

Disconnect and reconnect so the `docker` group membership takes effect. Verify
`docker compose version` works without `sudo`.

## 3. Prepare the deployment directory and environment

Create the directory used by the deployment workflow:

```bash
sudo mkdir -p /opt/docuchat
sudo chown ubuntu:ubuntu /opt/docuchat
cd /opt/docuchat
```

Create `/opt/docuchat/.env` with strong, unique secrets. The file stays on the
instance; the workflow only updates the Compose file and image tags.

```dotenv
POSTGRES_DB=docuchat
POSTGRES_USER=docuchat
POSTGRES_PASSWORD=replace-with-a-long-random-database-password
JWT_SECRET_KEY=replace-with-a-long-random-secret
ACCESS_TOKEN_EXPIRE_MINUTES=60
FRONTEND_ORIGIN=http://YOUR_EC2_PUBLIC_IP:3000
LOCAL_UPLOAD_DIR=/app/uploads
MAX_UPLOAD_SIZE_MB=10
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_REGION=us-east-1
AWS_S3_BUCKET=
GEMINI_API_KEY=
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
GEMINI_CHAT_MODEL=gemini-3.5-flash-lite
```

Generate secret values on the instance instead of reusing the example values:

```bash
openssl rand -hex 32
```

Set `FRONTEND_ORIGIN` to the exact URL users open in their browser. The S3
settings are optional when using the default local upload storage; set the
Gemini API key to enable AI answers. Restrict access to the environment file:

```bash
chmod 600 /opt/docuchat/.env
```

The Compose file uses named Docker volumes for PostgreSQL and local uploads.
They survive container replacement, but they are not a backup; arrange regular
database and volume backups.

## 4. Configure GitHub Actions

In the repository's **Settings → Secrets and variables → Actions**, add this
repository variable:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Browser-accessible API URL, e.g. `http://YOUR_EC2_PUBLIC_IP:8000` |

This value is embedded in the frontend image at build time. Do not use the
internal Compose hostname `http://backend:8000`; browsers cannot resolve it.
Rebuild and deploy after changing it.

Add these repository Actions secrets:

| Secret | Value |
| --- | --- |
| `EC2_HOST` | EC2 public IP address or DNS name |
| `EC2_USER` | `ubuntu` for the image above |
| `EC2_SSH_PRIVATE_KEY` | Full contents of the private key for the instance |
| `EC2_KNOWN_HOSTS` | Verified SSH host-key line(s) for `EC2_HOST` |
| `GHCR_USERNAME` | GitHub username that owns the registry read token |
| `GHCR_READ_TOKEN` | Classic GitHub PAT with `read:packages` access to these packages |

To populate `EC2_KNOWN_HOSTS`, obtain the instance's SSH host-key fingerprint
through a trusted channel such as AWS Systems Manager, then compare it with
`ssh-keyscan -t ed25519 EC2_HOST | ssh-keygen -lf -`. Once verified, save the
matching `ssh-keyscan -H -t ed25519 EC2_HOST` line(s) as the secret. The
workflow rejects unknown host keys rather than accepting a new key
automatically.

The workflow publishes private GHCR packages. The PAT must be able to read
those packages, and its username must match the token owner. Keep the token
only in GitHub Secrets; do not commit it or put it in `.env`.

## 5. Deploy and verify

Push or merge a commit to `main`. In **Actions**, confirm the workflow's tests,
image publishing, and deployment jobs succeed. The first deployment pulls the
images and starts PostgreSQL, the API, and the frontend.

Check the instance:

```bash
cd /opt/docuchat
docker compose --env-file .env ps
docker compose --env-file .env logs --tail=100 backend frontend
curl http://localhost:8000/health
```

The health endpoint should return `{"status":"ok","database":"connected"}`.
Open `http://YOUR_EC2_PUBLIC_IP:3000` in a browser and confirm the API URL is
reachable from that browser. Container logs are available with `docker compose
logs`; backend request logs include method, path, status, and duration, but not
request bodies or query-string values.

Subsequent pushes to `main` publish commit-specific images and replace the
running containers without rebuilding on the EC2 host. PostgreSQL and upload
data remain in their named volumes. To inspect disk use, run `docker system df`;
remove old images only after confirming they are no longer needed for rollback.

## Free-tier and operational notes

- AWS free usage depends on account age, region, instance type, storage,
  bandwidth, and current AWS terms. Review the Billing dashboard and set a
  budget alert; this guide cannot guarantee a zero-cost deployment.
- AI API usage, a domain name, TLS services, snapshots, and excess data
  transfer may incur separate charges.
- The default setup uses HTTP. Do not send sensitive production traffic without
  TLS.
- Keep the instance patched, limit SSH access, rotate credentials if exposed,
  and test restoring database backups.
