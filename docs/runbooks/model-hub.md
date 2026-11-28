# Runbook: ranking with ModelMistress (ADR-0014)

The platform can ask a local model to order the plant candidates for a spot (`placement.rank`). The rules still
decide which candidates exist, their scores and every rejection. Without a model the answer is the same as
`placement.suggest`. Only the owner runs the hub and creates keys; the platform never creates keys and never reads the
hub's owner token.

ModelMistress is a separate project: https://github.com/LoopyLuci/ModelMistress. Its README covers installing it and
pulling a model. The steps below assume it works on this machine.

## 1. Start the hub and get a chat model

```bash
model-mistress serve                  # foreground; leave it running
model-mistress pull qwen3:8b          # or any chat model you choose
model-mistress models                 # note the model id you will use
```

The hub listens on the loopback address. Its address is in the `control.json` file in the hub's home folder. Do not
paste the token from that file anywhere.

## 2. Create a peer key for the platform (owner only)

```bash
model-mistress keys create ppp-garden --requests-per-min 30 --tokens-per-day 200000 --concurrent 2 --model "qwen3*"
```

The command prints a key that starts with `mmk_`. It is shown once. The key may use only the models listed, and only the
chat route. To stop the platform at once, revoke it:

```bash
model-mistress keys revoke ppp-garden
```

## 3. Set the platform's settings in your shell

Keep the key out of files in the repository. Set these in the shell that starts the platform:

```bash
export PPP_MODEL_URL=http://127.0.0.1:<port>   # the hub's loopback address; must be 127.0.0.1, localhost or ::1
export PPP_MODEL_KEY=<the mmk_ key>
export PPP_MODEL_NAME=<the model id from step 1>
export PPP_MODEL_TIMEOUT_MS=30000              # optional; the default is 30000 (see step 4 for a cold load)
```

If any of the first three is missing, the model link is off and `placement.rank` answers with the rules order.

## 4. Check it

Call the capability for a design you have (the CLI lists the flags with `help`):

```bash
npx tsx apps/cli/src/main.ts placement.rank --design-id <design id> --x 2 --y 3 --limit 6
```

Timing on this machine (2026-11-28, `Qwen3VL-4B-Instruct-Q4_K_M`): a call with the model not loaded took about 60 s,
and a call after that took about 1.3 s. Two calls with the 30 s default both timed out, and the model was not loaded
afterwards, so a call that gives up does not leave the model loaded. To load it before the platform needs it, make one
call with a longer timeout:

```bash
PPP_MODEL_TIMEOUT_MS=180000 npx tsx apps/cli/src/main.ts placement.rank --design-id <design id> --x 2 --y 3 --limit 6
```

Then the default 30 s is enough for as long as the hub keeps the model loaded. This runbook does not say how long that
is; it has not been measured.

Read two fields. `ranking.source` is `model` when the model ordered the candidates, and `rules` when it did not.
`ranking.reason` says why the rules order was used (null when the model ordered them). `version.modelVersion` reads
`modelmistress:<model id>` on a result the model ordered, and `none` otherwise.

## What the reasons mean

| `ranking.reason` | Meaning | What to do |
|---|---|---|
| `model_not_configured` | One of `PPP_MODEL_URL`, `PPP_MODEL_KEY`, `PPP_MODEL_NAME` is missing | Set it (step 3) |
| `model_url_not_loopback` | The URL is not on this machine. The platform refuses, so the key is never sent elsewhere | Use the hub's loopback address |
| `model_url_invalid` | The URL is not an http or https address | Fix the URL |
| `model_timeout_invalid` | `PPP_MODEL_TIMEOUT_MS` is outside 100 to 600000 | Fix the value |
| `model_unreachable` | Nothing answered at the address | Is the hub running? Is the port right? |
| `model_timeout` | The model did not answer in time, usually because it is not loaded (a cold load took about 60 s here) | Make one call with `PPP_MODEL_TIMEOUT_MS=180000` (step 4) to load the model, then retry |
| `model_http_401` | The key is wrong or was revoked | Check the key, or create a new one |
| `model_http_403` | The key may not use this model | Add the model to the key's allow-list |
| `model_http_429` | The key's request or token quota is used up | Wait, or raise the quota |
| `model_http_<other>` | The hub refused or failed | Read the hub's logs (its `logs.tail` operation, or the dashboard at `/ui`) |
| `model_bad_response` | The reply had no message text | Check the model in the hub |
| `invalid_json`, `not_an_order_object`, `not_a_permutation`, `empty_reply` | The model did not answer in the required format, or left out or repeated a candidate | The rules order is used. Try another model; a repeated failure means the model is not suitable |
| `fewer_than_two_candidates` | There was nothing to order | No action |

## Safety

- The key is a secret. It is never written to a file in the repository, never printed by the platform, and never
  part of a result.
- The model cannot write anything. Designs, the feedback log and the archive are not changed by a ranking.
- A model that is slow, down or wrong never changes which plants are allowed. It can only change the order, and
  only when it gives a complete, valid order.
