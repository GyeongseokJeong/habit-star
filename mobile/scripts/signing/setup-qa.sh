#!/usr/bin/env bash
# Run once in a trusted owner's terminal, with gh authenticated for this repository.
set -euo pipefail
set +x
umask 077
repo=GyeongseokJeong/habit-star
vault=${1:-"$HOME/.byeolharu/qa"}
export GH_HOST=github.com
[[ "$(gh api user --jq .login)" == GyeongseokJeong ]]
api="repos/$repo/environments/android-qa"
[[ "$(gh api "$api" --jq .deployment_branch_policy.custom_branch_policies)" == true ]]
[[ "$(gh api "$api/deployment-branch-policies" --jq '.total_count == 1 and .branch_policies[0].type == "branch" and .branch_policies[0].name == "main"')" == true ]]
existing=$(gh secret list --env android-qa -R "$repo" --json name --jq '.[].name')
pins=$(gh variable list --env android-qa -R "$repo" --json name,value --jq '.[] | select(.name=="QA_CERT_SHA256") | .value')
if [[ -n "$existing$pins" && ! -f "$vault/qa.p12" ]]; then
  echo 'Existing QA configuration detected. Restore the original vault first.' >&2; exit 1
fi
mkdir -p -m 700 -- "$vault"
if git -C "$vault" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo 'Choose a directory outside Git.' >&2; exit 1
fi
key="$vault/qa.p12"
if [[ ! -f "$key" ]]; then
  [[ ! -e "$vault/qa.sha256" && ! -L "$key" ]]
  keytool -genkeypair -alias byeolharu-qa -keyalg RSA -keysize 3072 -validity 10000 \
    -dname 'CN=Byeolharu QA only' -storetype PKCS12 -keystore "$key"
fi
read -rsp 'QA keystore password (confirm for upload): ' QA_PASS; echo
export QA_PASS
pin=$(keytool -exportcert -keystore "$key" -storepass:env QA_PASS -alias byeolharu-qa | openssl dgst -sha256 -r | cut -d' ' -f1)
[[ "$pin" =~ ^[a-f0-9]{64}$ && "$pin" != "$(cat "$(dirname "$0")/play-upload.sha256")" ]]
[[ ! -e "$vault/qa.sha256" || "$(cat "$vault/qa.sha256")" == "$pin" ]]
[[ -z "$pins" || "$pins" == "$pin" ]]
[[ -z "$existing" || -n "$pins" ]] || { echo 'Check incomplete remote configuration before restoring.' >&2; exit 1; }
printf '%s\n' "$pin" > "$vault/qa.sha256"
if [[ -z "$pins" ]]; then gh variable set QA_CERT_SHA256 --env android-qa -R "$repo" --body "$pin"; fi
if ! grep -qx ANDROID_QA_KEYSTORE_BASE64 <<<"$existing"; then
  openssl base64 -A -in "$key" | gh secret set ANDROID_QA_KEYSTORE_BASE64 --env android-qa -R "$repo"
fi
if ! grep -qx ANDROID_QA_PASSWORD <<<"$existing"; then
  printf '%s' "$QA_PASS" | gh secret set ANDROID_QA_PASSWORD --env android-qa -R "$repo"
fi
unset QA_PASS
echo "QA certificate SHA-256 $pin. Keep the keystore and its password backed up separately."
