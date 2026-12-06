# Native notification registration protocol v1

Implementation contract under the approved Employee/Owner native design. A valid
signature proves possession of an installation key, never an authenticated user,
current session, consumed challenge, workspace grant or delivery authorization.
Those remain transaction-time server checks. This contract creates no session
bearer and does not alter the state-only `/api/mobile/v1/session` endpoint.

## Identity and challenge

Native generates a P-256 signing key in its OS-protected key store. JavaScript may
receive its canonical public SPKI and public fingerprint; it never receives the
private key, provider token or browser session cookie. Initial enrollment/rebind
requires an actual browser-authenticated, same-origin POST and explicit native
user confirmation. The resulting challenge contains only nonsecret metadata.
Native signs it and uploads token/proof to the fixed configured-origin endpoint
using a cookie-free native client. Rotation/detach cannot rebind account authority.

`NativeChallenge` is a closed object, with every field required:

| Field | v1 value |
| --- | --- |
| version | number1 |
| operation | `enroll`, `rotate` or `detach` |
| challengeId | canonical lowercase UUIDv4 |
| nonce | canonical unpadded base64url, exactly32 decoded bytes |
| origin | canonical URL origin only; HTTPS, or HTTP for the exact explicit development loopback aliases already supported by the shell |
| environment | `test` or `production` |
| platform | `ios` or `android` |
| appId | 2-10 dot-separated ASCII identifiers, each starts with a letter, then letters/digits/underscore/hyphen; total max200 bytes |
| provider | iOS:`apns-sandbox`/`apns-production`; Android:`fcm` |
| keyFingerprint | lowercase64-hex SHA256 of canonical uncompressed P-256 DER SPKI |
| expectedGeneration | canonical lowercase UUIDv4, or null for initial enrollment; rotation/detach require a generation |
| issuedAt / expiresAt | canonical UTC ISO8601 with millisecond precision; expiresAt is exactly120 seconds after issuedAt |

The codec validates syntax, not whether an origin/app/environment is configured.
HTTP loopback aliases are `localhost`, `127.0.0.1`, `10.0.2.2` and `[::1]`.
Only explicit owned development runtime configuration may issue those challenges;
release configuration still requires the shell's non-local HTTPS DNS origin.
No path, credentials, query, fragment, trailing slash or noncanonical alias is
accepted in signed origin metadata. The server supplies its canonical origin.

Canonical public keys are unpadded base64url of DER SubjectPublicKeyInfo, EC P-256
only, uncompressed point. Re-export via the P-256 JWK coordinates to canonical
SPKI and require byte equality. Reject alternate encodings, trailing bytes,
wrong curves/key types and oversized input. Fingerprints are public identifiers.

## Signed bytes

UTF8 of `NEVORA_NATIVE_REGISTRATION_V1\n`, immediately followed by compact JSON
of this fixed tuple (no whitespace/newline after it):

```text
[1,operation,challengeId,nonce,origin,environment,platform,appId,provider,keyFingerprint,expectedGeneration,issuedAt,expiresAt,tokenDigest]
```

`tokenDigest` is lowercase SHA256 of the exact canonical provider-token UTF8
bytes for enroll/rotate; it is null for detach, which rejects a token argument.
APNs token text is lowercase, even-length hex, 2-2048 characters (no fixed token
size assumed). FCM is an opaque case-sensitive string of 1-4096 printable ASCII
characters excluding space/control characters; never trim or normalize it.
All bodies/protocol strings have bounded lengths before crypto/JSON work.

Signature is SHA256/ECDSA in ASN.1 DER format, unpadded canonical base64url, at
most72 decoded bytes. Verification requires the challenge's matching public
fingerprint and `issuedAt <= now < expiresAt`. Server uses its stored challenge,
never a caller-supplied replacement. Consumed/replayed challenges and current
generation/session checks are enforced in the durable completion transaction.

## Protected material

`NativeMaterialBinding` contains exactly origin, environment, platform, appId,
provider, keyFingerprint and generation, with the same validation rules.
Native token envelope uses a server-configured32-byte key, HKDF-SHA256 purpose
`nevora:native-push:token:v1` (empty salt), AES256GCM with a random12-byte IV and
16-byte tag. AAD is the UTF8 prefix `NEVORA_NATIVE_TOKEN_V1\n` plus compact JSON
`[origin,environment,platform,appId,provider,keyFingerprint,generation]`.
Envelope is `v1.` followed by canonical unpadded base64url of IV/tag/ciphertext.
Plaintext is only canonical token UTF8. Every field substitution, wrong key,
tampering, oversized/noncanonical envelope or Web Push ciphertext fails closed.
Errors use a fixed generic message; never echo input or raw provider diagnostics.

## Durable completion requirements

Challenge/installation/session/account/token uniqueness/generation and receipt
updates occur atomically. A retry can return its existing result only if signed
input is identical and its resulting generation is still current. Rebind retires
old material/deliveries; old callbacks cannot finish/invalidate replacements.
Current active Employee/Owner authority is mandatory for enrollment/rotation;
detach may remove a revoked registration but cannot grant new access. Cleanup
and delivery must fail closed on database uncertainty. None of the pure crypto
helpers alone establish these durable properties.

APNs/FCM credentials, real enrollment and delivery remain disabled until the
separate account/device/controlled-test steps. Protocol tests use ephemeral
in-memory keys and fictional tokens; golden files contain only public tuples.


## HTTP and configuration

The iPhone app uses bearer twins of status and challenge at
`/api/mobile/v1/{employee|owner}/notifications/device/{status|challenge}` (Dec 6, 2026). `withNativeEmployee` or
`withNativeOwner` checks the app session first; the same handlers then refuse a cookie, a browser Origin or
`Sec-Fetch-Site` other than `none`, and a path that isn't the caller's role. Body rules, binding and SQL are the
browser's. Completion stays the cookie-free route below. The app's Turn on sends `reconcile`, never a plain
`enroll`: a registration turned off, ended by sign-out or made by another person on the same iPhone keeps its row
under the key, and a plain `enroll` (expected generation `null`) would conflict every time. The app signs the
`enroll` that `reconcile` returns, with whatever generation the server captured; `rotate` and `detach` must echo the
generation the app sent.

All three `/api/mobile/v1/notifications/{status,challenge,complete}` endpoints
use POST, reject query/path selectors and return private no-store JSON. Bodies
are flat, closed JSON objects: at most16KiB of actual UTF8 bytes and a two-second
total read deadline. Duplicate decoded keys, invalid UTF8, unknown fields and
nested values are rejected. Errors never reflect SQL, input or provider material.

- Status: `keyFingerprint`. Actual browser session and exact configured Origin
  required. Returns only `active {generation}` or `off` for that session's device.
- Enrollment challenge: `operation:"enroll"`, `platform`, `spki`, `operationId`,
  `expectedGeneration` (null initially). Exact browser Origin and actual active
  Employee/Owner proof required. Server selects origin/environment/app/provider
  and derives the public fingerprint; account/session selectors are forbidden.
- Rotation/detach challenge: `operation:"rotate"|"detach"`, `keyFingerprint`,
  `operationId`, `expectedGeneration`. Cookie-free native request; no browser
  session read. Stored ownership remains fixed. Issuance alone grants no access;
  completion still requires the installation's signature and current generation.
- Completion: `challengeId`, `nonce`, `token` (null for detach), `signature`.
  Cookie-free native request. The server reads its own immutable challenge and
  private account/session context. Foreign Origin and cross-site requests fail.

Public operation IDs are canonical UUIDv4 and give identical issuance retries
within the challenge lifetime. Each key is limited to five challenges per minute,
each actor to20, serialized under native advisory locks. Expired challenges and
receipts are reaped in bounded cleanup batches after a day; active receipts are
only usable during the original120-second signed lifetime. Old generations never
reactivate after rebind, rotation or detach. A new browser-authorized status read
resolves uncertainty after that lifetime. Cross-key token takeover is refused;
reinstall/recovery UX remains a dependent platform integration requirement.

`readNativeRegistrationConfig` returns unavailable unless every setting is
explicit: `NATIVE_PUSH_REGISTRATION_ENABLED=true`, `NATIVE_PUSH_ENVIRONMENT`,
`NATIVE_PUSH_ORIGIN`, `NATIVE_PUSH_IOS_APP_ID`, `NATIVE_PUSH_IOS_PROVIDER`,
`NATIVE_PUSH_ANDROID_APP_ID`, and canonical base64url32-byte
`NATIVE_PUSH_TOKEN_ENCRYPTION_KEY`. Never paste the protection key into this
file/chat. Test uses `apns-sandbox`; production uses `apns-production` and requires
an actual production process with no preview/development Vercel selector.
Release configuration accepts only canonical non-local HTTPS DNS origins.
Owned loopback runtime qualification remains separate; this config introduces no
development bypass. No APNs/FCM credentials or delivery flags are read here.

Cleanup removes encrypted material and cancels pending/leased native deliveries
on session deletion, inactive/unsupported employee or inactive workspace. Natural
cookie expiry alone follows the existing notification policy: it prevents fresh
enrollment/rotation but is not a logout event for durable delivery. Delivery still
requires the stored session row and all current business checks. Native dispatch
and bounded cleanup scheduling are not activated by registration code alone.

Local real-SQL command (allowlisted test-only environment):
`node scripts/payroll-postgres.mjs vitest.native-push-regressions.config.mts`.
Set only `NEVORA_TEST_PG_BIN` to an installed local PG binary directory; never
supply an existing application/test database. The launcher creates a new loopback
cluster and the adapters independently own/dispose each fictional database.

## Explicit recovery after lost native completion

The browser challenge boundary also accepts operation `reconcile`, with the same closed fields as enrollment and `expectedGeneration:null`. This is reached only after deliberate Review app setup confirmation. The current real browser session authorizes issuance. The repository captures the installation's current generation once; the resulting wire challenge is ordinary `enroll` with that exact expected generation, current account/session and operation ID. Native validates scope and signs with the installation key; completion still compares the captured revision atomically. Concurrent rotation/rebinding conflicts and is never retargeted. Ordinary `enroll` null semantics remain unchanged. Status still reveals only the current session's active binding; no cross-account generation lookup was added. Preserve active and detached/tombstone completion receipts natively. This recovers lost enrollment, rotation and detach acknowledgments through fresh proof rather than treating browser metadata as active enrollment. Tests use fictional accounts and actual PostgreSQL commit-then-drop responses.
