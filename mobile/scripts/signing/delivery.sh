#!/usr/bin/env bash
# Only a public, short-lived recipient certificate is passed to Actions.
set -euo pipefail
set +x
umask 077
dir=$(cd -- "$(dirname -- "$0")" && pwd)
case "${1:-}" in
  init)
    home=${2:?New private directory outside the checkout}
    mkdir -m 700 -- "$home"
    home=$(cd "$home" && pwd)
    if git -C "$home" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
      rmdir "$home"; echo 'Use a location outside Git' >&2; exit 1
    fi
    openssl req -newkey rsa:3072 -x509 -sha256 -days 365 -subj /CN=Byeolharu-Delivery \
      -keyout "$home/recipient.key" -out "$home/recipient.pem"
    openssl x509 -in "$home/recipient.pem" -outform DER | openssl base64 -A > "$home/recipient-public.txt"
    openssl x509 -in "$home/recipient.pem" -fingerprint -sha256 -noout
    ;;
  seal)
    file=${2:?Artifact required}
    [[ -s "$file" && ! -e "$file.cms" ]]
    cert=$(mktemp)
    trap 'rm -f "$cert"' EXIT
    : "${RECIPIENT_CERT:?Supply only the public delivery certificate}"
    printf '%s' "$RECIPIENT_CERT" | openssl base64 -A -d | openssl x509 -inform DER -out "$cert"
    openssl x509 -in "$cert" -checkend 0 -noout
    openssl x509 -in "$cert" -noout -pubkey | openssl rsa -pubin -text -noout | grep -E '^Public-Key: \((3072|4096) bit\)$'
    openssl x509 -in "$cert" -noout -fingerprint -sha256
    openssl cms -encrypt -binary -outform DER -aes-256-gcm -in "$file" -out "$file.cms" \
      -recip "$cert" -keyopt rsa_padding_mode:oaep -keyopt rsa_oaep_md:sha256
    ;;
  open)
    home=${2:?Private directory}
    file=${3:?Encrypted artifact}
    [[ -s "$file" && "$file" == *.cms && ! -e "${file%.cms}" ]]
    tmp=$(mktemp "$file.XXXXXX")
    trap 'rm -f "$tmp"' EXIT
    openssl cms -decrypt -binary -inform DER -recip "$home/recipient.pem" -inkey "$home/recipient.key" \
      -in "$file" -out "$tmp"
    case "$file" in
      *.aab.cms) java "$dir/VerifyPlayBundle.java" "$tmp" "$dir/play-upload.sha256" ;;
      *.apk.cms) unzip -tq "$tmp" >/dev/null ;;
      *) exit 1 ;;
    esac
    mv -n "$tmp" "${file%.cms}"
    ;;
  *) echo 'delivery.sh init DIR | seal FILE | open DIR FILE.cms' >&2; exit 2 ;;
esac
