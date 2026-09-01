# CI/CD Setup Guide

## Required: EXPO_TOKEN

You need to add your Expo access token as a GitHub repository secret.

### Steps:

1. **Get your Expo token:**
   ```bash
   cd inventory-app
   npx eas token:create --read-only
   ```

2. **Add to GitHub:**
   - Go to your GitHub repo → Settings → Secrets and variables → Actions
   - Click "New repository secret"
   - Name: `EXPO_TOKEN`
   - Value: (paste the token from step 1)

## Workflows

### 1. `ota-update.yml` — Auto OTA Update
- **Triggers:** Push to `main` branch
- **What it does:** Publishes an OTA update to the production branch
- **Result:** Existing app users auto-update on next launch

### 2. `build-apk.yml` — Build APK
- **Triggers:** Manual dispatch or version tags (`v*`)
- **What it does:** Starts an EAS build for Android APK
- **Result:** APK available on EAS dashboard for download

### 3. `build-and-publish.yml` — Release (OTA + APK)
- **Triggers:** GitHub Release published
- **What it does:**
  1. Publishes OTA update first
  2. Then starts APK build
- **Result:** Users get auto-update + new APK available

## Workflow

### Quick code fix → Auto update users:
```
git push origin main
→ OTA update published automatically
→ Users get update on next app launch
```

### New version with APK:
```
git tag v1.1.0
git push origin v1.1.0
→ Creates GitHub Release
→ Publishes OTA update + builds APK
```

### Manual APK build:
```
Go to GitHub → Actions → Build APK → Run workflow
→ Select profile (preview/development)
→ APK builds on EAS
```

## EAS Branch Mapping

- `production` branch → maps to your app builds
- OTA updates target the `production` branch
- All builds use the same runtime version policy (`appVersion`)
