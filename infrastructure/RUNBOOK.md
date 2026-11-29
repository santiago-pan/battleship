# AWS runbook — Sea Battle on games.onepanfamily.com

Sea Battle is served from the platform that already hosts Who Is Who: CloudFront
distribution `<DISTRIBUTION_ID>`, bucket `games.onepanfamily.com` (eu-west-1), Origin
Access Control `<OAC_ID>`, security headers policy
`<HEADERS_POLICY_ID>`, and the existing `IndexFunction`.

Publishing it needs three changes, then a deploy. **You run every command yourself**,
from this project's root folder. Nothing existing is modified except the bucket
policy, which gains one statement.

## 1. Download the current distribution config (read-only)

```bash
aws cloudfront get-distribution-config --id <DISTRIBUTION_ID> > infrastructure/.work/dist-current.json
```

## 2. Prepare the new config locally (no AWS call)

```bash
node infrastructure/add-game-behavior.mjs infrastructure/.work/dist-current.json infrastructure/.work/dist-new.json --game sea-battle --oac <OAC_ID> --headers <HEADERS_POLICY_ID>
```

It prints the `ETag` for the next step and a summary. The only additions are one origin
(`s3-private-sea-battle`, the same bucket signed with the OAC) and one behavior
(`/sea-battle*`: private origin, HTTPS redirect, `IndexFunction`, security headers).

## 3. Apply it

```bash
aws cloudfront update-distribution --id <DISTRIBUTION_ID> --if-match <ETag from step 2> --distribution-config file://infrastructure/.work/dist-new.json --query "Distribution.[Id,Status]" --output text
```

## 4. Let CloudFront read the new prefix

`put-bucket-policy` replaces the whole policy, so `infrastructure/bucket-policy.json`
contains the existing Who Is Who statement plus a new one for `sea-battle/*`.

```bash
aws s3api put-bucket-policy --bucket games.onepanfamily.com --policy file://infrastructure/bucket-policy.json
```

## 5. Deploy

`.env` is already filled in with the bucket, region and distribution ID.

```bash
npm run deploy
```

It runs the checks and the build, asks before uploading, uploads only under
`sea-battle/`, never deletes anything, and verifies
https://games.onepanfamily.com/sea-battle/.

## Check

```bash
curl -sI https://games.onepanfamily.com/sea-battle/ | head -12
```

Expect `HTTP/2 200` with the security headers. The other games must still answer:
`/who-is-who/`, `/add-numbers/`, `/balloon-pop/`, `/colourmix/`, `/flip-match-game/`,
`/color-tap/`.
