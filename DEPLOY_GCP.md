# ☁️ Deploying to Google Cloud Platform (GCP)

This bot supports **2 GCP deployment modes**:
1. **Compute Engine (`e2-micro` Always Free)** — **Recommended**: runs 24/7 for free using long polling, and persists `data/users.json` directly on VM disk.
2. **Cloud Run (Serverless)** — Scales to zero automatically using the included `Dockerfile` and built-in **Webhook mode**.

---

## Option 1: Compute Engine (`e2-micro` Always Free) — Recommended

### 1. Create an Always Free VM
Eligible Always Free specs:
- **Region**: `us-west1`, `us-central1`, or `us-east1`
- **Machine type**: `e2-micro`
- **Boot disk**: `30 GB` Standard persistent disk (`pd-standard`), OS: **Ubuntu 24.04 LTS**

```bash
gcloud compute instances create fpl-predictor-bot \
  --zone=us-central1-a \
  --machine-type=e2-micro \
  --image-family=ubuntu-2404-lts-amd64 \
  --image-project=ubuntu-os-cloud \
  --boot-disk-size=30GB \
  --boot-disk-type=pd-standard
```

### 2. SSH into the VM & Install Node.js 22 + PM2
```bash
gcloud compute ssh fpl-predictor-bot --zone=us-central1-a
```
Inside the VM:
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git
sudo npm install -g pm2
```

### 3. Configure Passwordless GitHub Pulls (SSH Deploy Key)
```bash
ssh-keygen -t ed25519 -C "gcp-fpl-bot" -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```
Add the printed public key to **GitHub Repo → Settings → Deploy keys → Add deploy key** (read-only is sufficient).

### 4. Clone, Configure `.env`, & Run 24/7 with PM2
```bash
git clone git@github.com:filzav/fpl-predictor-bot.git
cd fpl-predictor-bot
npm ci --omit=dev

cp .env.example .env
nano .env
# Required: TELEGRAM_BOT_TOKEN=<token from @BotFather>
# Recommended if using FPL_COOKIE:
#   FPL_OWNER_TELEGRAM_ID=<your Telegram user ID from @userinfobot>
#   FPL_OWNER_TEAM_ID=<your FPL Team ID>

pm2 start src/index.js --name fpl-bot
pm2 save
pm2 startup
# Run the sudo command printed by `pm2 startup`
```

### 5. Monitoring & Updating
```bash
pm2 logs fpl-bot
pm2 status

# Deploy updates from GitHub:
cd ~/fpl-predictor-bot
git pull && npm ci --omit=dev && pm2 restart fpl-bot
```

---

## Option 2: Cloud Run (Serverless + Webhook Mode)

> **Note:** Cloud Run filesystems are ephemeral — `data/users.json` resets on cold starts unless replaced with Firestore/Cloud Storage. Also, `WEBHOOK_SECRET` is **mandatory** whenever `WEBHOOK_URL` is set.

### 1. Initial Deploy (to Obtain Service URL)
From the repo root (after `gcloud auth login` and `gcloud config set project <PROJECT_ID>`):
```bash
gcloud run deploy fpl-predictor-bot \
  --source . \
  --region asia-southeast2 \
  --allow-unauthenticated \
  --min-instances=0 \
  --max-instances=1 \
  --set-env-vars="TELEGRAM_BOT_TOKEN=YOUR_BOT_TOKEN,WEBHOOK_SECRET=your_random_secret_123"
```

### 2. Set `WEBHOOK_URL`
Copy the **Service URL** from step 1 (e.g., `https://fpl-predictor-bot-xxxx-et.a.run.app`) and update the service:
```bash
gcloud run services update fpl-predictor-bot \
  --region asia-southeast2 \
  --update-env-vars="WEBHOOK_URL=https://fpl-predictor-bot-xxxx-et.a.run.app"
```

### 3. Trigger Webhook Registration
Visit `https://fpl-predictor-bot-xxxx-et.a.run.app` once (or `curl` it) and verify Cloud Run logs show:
`✅ Telegram webhook registered: https://.../webhook`
