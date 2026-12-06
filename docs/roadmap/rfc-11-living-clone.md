---
description: "RFC-11, partly shipped in 0.6.0: a Simulation runs forward on a clock as a living clone, with a record any tool can verify offline: tick leaves, a Merkle tree head, checkpoints, a bounded entries log and an outcome store. It amends RFC-04 with a budget window for clones."
---

# RFC-11: A clock, a living clone and its record

*Simulation · runtime · evidence*

| | |
|---|---|
| Status | Partly shipped in 0.6.0: `spec.clock`, `spec.clone` and the RFC-04 budget window. The record is proposed (2026-11-29). |
| Changes | `Simulation.spec.clock` and `Simulation.spec.clone`, with its `open` and `agentic` blocks, are added. A normative record for a running clone is defined: the tick leaf, the tree head, the checkpoint header, the entries record and the outcome store. RFC-04 gains a budget window for clones. |
| Depends on | RFC-02 (the extension port), RFC-04 (the enforcement decision) |
| Lands in | 0.6.0, additively. `spec` is closed, so the new members need a minor release; every 0.5.x document stays valid and means what it meant. |

## Gap

A Simulation describes a world up to the end of its history and stops. Nothing in the standard says how to run that
world forward, how often it moves, what may change it while it runs, or what a running world leaves behind that a
second tool could check. An implementation that streams a world forward today would do it in its own private format,
and a consumer of the stream could verify nothing about it offline.

The model-assisted mode makes the gap sharper. RFC-04 decides one call at a time, and a skill's budget is spent once:
a world that runs for a year would make its second model call over budget.

## Proposal

### `spec.clock`

```yaml
spec:
  clock:
    tick: P1D
```

`tick` is an ISO 8601 duration of whole days, hours, minutes or seconds, such as `P1D`, `PT6H` or `P1DT12H`. A
calendar month or year is refused, since a tick is a fixed length of time. When `spec.clone` is present and `clock` is
not, the tick is `P1D`. Tick `k`, from 1, covers `(G + (k - 1) tick, G + k tick]`, where `G` is the instant at which
the world's history ends. A conforming implementation draws no value from the tick: the same world at `PT1H` and at
`P1D` holds the same records.

### `spec.clone`

```yaml
spec:
  fidelity: agentic                     # or deterministic; both exist since 0.5.5
  clock: { tick: P1D }
  clone:
    streams: [membership_events]
    open:                               # what any author, person or model, may change
      membership_version.end.hazardPerYear: { times: ["0.5", "2"], by: [plan] }
      membership_version.transitions.plan: { klPerDecision: "0.05", klPerWindow: "2", by: [plan, region] }
    agentic:                            # only with fidelity: agentic
      endpoint: http://127.0.0.1:8080
      budgetWindow: P7D
      scenario:  { skill: clone-scenario, every: P7D, notes: "A price rise for plan basic in March." }
      archetype: { skill: clone-archetype, by: [plan, region], every: P7D }
```

| Member | Required | Meaning |
|---|---|---|
| `streams` | yes | The emits the clone streams, by `exposeId`, each one of the Simulation's `emits[]`. |
| `window` | no | The length of a scoring window, a whole number of ticks; `P7D` by default. |
| `open` | no | Each parameter an author may change while the clone runs, keyed `<exposeId>.<path>`, where the path is the implementation's name for a parameter of that emit. A rate, a hazard or a dwell takes `times`, a closed range of multipliers as decimal strings that holds `"1"`. A transition row takes `klPerDecision` and `klPerWindow`, caps in nats as decimal strings, and a rate, a hazard or a dwell may take `klPerWindow` beside `times`. `by` names the columns whose levels form the parameter's groups, at most 256 groups. A parameter not listed cannot change. |
| `agentic` | with `fidelity: agentic` only | How a model is asked: `endpoint`, `budgetWindow`, and one block per skill role (`scenario`, `archetype`, `text`), each naming one of `skills[]` by `skill` and a cadence `every`. |

`endpoint` is `http://` with a literal loopback address, `127.0.0.1` or `[::1]`, and a port. A host name is refused,
`localhost` included, so name resolution cannot move the endpoint off the machine. `budgetWindow` is required, and
`every` and `budgetWindow` are whole numbers of ticks. `notes` is inline text, or a descriptor `{mediaType: text/markdown, digest, size}` of a blob in the
bundle's content store (below); either way the bundle's digest binds it.

How an implementation continues each history past `G` (its dwell, end and arrival rules) is not part of this RFC. Those
are the implementation's own module facts, declared under its `extensions` namespace (RFC-02).

### The record of a running clone

A clone's record is normative, so a second tool can verify a clone it did not run. Every JSON document below is
canonicalised per RFC 8785 before it is hashed, and every digest is `sha256:` and 64 lowercase hex digits.

**The tick leaf.** One per tick, and leaf 0 for genesis:

```json
{"genesis":"sha256:…","leaf":"flux-clone-leaf/1","tick":0}
{"entries":"sha256:…","leaf":"flux-clone-leaf/1","streams":{"membership_events":{"digest":"sha256:…","rows":412}},"tick":1}
```

`genesis` is the digest the implementation attests for the whole run up to `G`, over every emit (the engine's `runDigest`). A stream's `digest` is the SHA-256 of that tick's
NDJSON bytes of the stream, exactly as written, each line ending in a line feed; a stream with no row that tick has
`rows` 0 and the digest of the empty string. `entries` is the digest of the entries that took effect at the tick, in
the order the entries log holds them, or `null`. Under `fidelity: agentic`, a leaf also holds `calls`, one object per
model call due at the tick: its `key` (`seedPath`, `modelPin`, `promptDigest`, `policyDigest`), the `outcome`'s digest,
the `verdict` (`accepted`, `pulledBack`, `refused` or `fallback`) and the digest of what the call `produced`, or
`null`; and `decisions`, the digest of the tick's decision records.

**The tree head.** The leaves form a Merkle tree as RFC 9162 section 2.1.1 defines it: a leaf hashes as
`SHA-256(0x00 || leaf)` over its canonical bytes, a node as `SHA-256(0x01 || left || right)`, split at the largest
power of two below the number of leaves, and the empty tree as the SHA-256 of the empty string. This is not RFC-09's
file tree, whose leaves hold a path and a digest and whose empty root differs; only the node rule is shared. The head after tick `N`, over leaves 0 to `N`, is the
clone's digest at `N`. A verifier that holds a head can recompute it from the record, and can check that one head
extends another with RFC 9162's consistency proofs.

**The checkpoint header.** A checkpoint lets an implementation resume without replaying from genesis. It is two blobs
of the clone's content store at `checkpoints/`: a header, which the clone's own records cite, and a body, which the
header cites. Those records are not bound, so checkpoints are the one exception to the rule below that descriptors
come from bound records: a checkpoint is trusted only as far as the clone's directory is. The body's content is the implementation's; the header is normative:

```json
{"arrivalCursor":118,"body":{"digest":"sha256:…","mediaType":"application/gzip","size":7340032},"checkpoint":"flux-clone-checkpoint/1","cloneId":"sha256:…","entries":3,"kernel":"0.2.0","outcomes":12,"plain":{"digest":"sha256:…","size":30422016},"planDigest":"sha256:…","rows":{"membership_events":91650},"tick":300,"treeEdge":["sha256:…","sha256:…"]}
```

`treeEdge` holds the tree's right edge at the tick, at most `log2(N) + 1` hashes, so the head at `tick` follows from
the header alone. `body` is a descriptor of the body's stored bytes: a reader checks their size and then their digest
before anything else reads them. `plain` states the size and digest of the body once inflated, and equals `body`'s
when the body is stored uncompressed. Since the header is not bound, a reader refuses a `plain.size` above a ceiling
it sets before it inflates a byte, inflates to at most `plain.size` bytes, and checks `plain.digest` before it parses
the body. A checkpoint is a cache, never evidence: whoever can write the clone's
directory can write a header and a body that agree. A reader that does not trust the directory resumes from genesis.

**The entries log.** `entries.ndjson`, one canonical object per line, written and synced before the first record it
shapes:

```json
{"author":"person","from":61,"group":{"plan":"basic"},"parameter":"membership_version.end.hazardPerYear","seq":4,"value":1500}
{"author":"archetype","from":63,"group":{"plan":"basic","region":"north"},"parameter":"membership_version.transitions.plan","seq":5,"value":{"basic":930000,"plus":60000,"pro":10000}}
```

An author gives three members: `parameter`, `group` (a level for each column of the parameter's `by`) and `value`. A
multiplier's `value` is an integer in thousandths (1500 is 1.5 times the bundle's value). A transition row's `value` is
an object from each state the bundle allows to an integer weight in millionths, summing to 1,000,000, with at least one
for every allowed state and no state the bundle forbids. The implementation sets the other three: `author` (`person`
for an entry a person submits, or `scenario` or `archetype` for a skill's accepted proposal), `seq`, the entry's place
in the log, and `from`, the tick from which it holds, which is the first tick not yet generated or a model's cadence
start. An author therefore cannot backdate an entry or choose how it ranks.

The latest entry per group and parameter wins; every value is measured from the bundle's own value; ties go by
`author` (`person`, then `scenario`, then `archetype`), then `seq`. An entry outside the `open` block's `times` is
refused. A transition row whose divergence from the bundle's row exceeds `klPerDecision` is pulled back along the
exponential tilt path until it is within the cap, or replaced by the bundle's row.

`klPerWindow` caps, for one parameter, the sum over its groups of each group's divergence from the bundle's law in
force: `KL(q || p)` for a tilted row and `m ln m - m + 1` for a multiplier `m`. An implementation checks it when it
accepts an entry, before any record the entry shapes: a row that would pass it is pulled back to fit what remains, and
a multiplier that would pass it is refused. The law changes only when an entry is accepted, so the cap holds in every
window, and it does not grow with the number of entities. Implementations publish vectors for the pull-back.

**The outcome store.** Under `fidelity: agentic`, every model call's outcome is a blob of the clone's content store at
`outcomes/`: the bytes the model server returned, as received, or a typed
record of a non-answer (a refusal, a timeout, a transport error, a failed check, a budget refusal) that holds its kind
and its reason and no time. `outcomes.ndjson` maps each call's `key` to its outcome's descriptor
(`mediaType`, `digest`, `size`), the model identity the server reported, and the tokens requested and used. An outcome
is written and synced before the first record of its cadence is drawn. A replay reads outcomes and never calls a
model; a missing or changed outcome refuses the replay at its tick. The index is trusted through the head: each
outcome's digest is bound into its tick's leaf.

**Content stores.** A bundle's store is `store/` at the bundle's root; a clone's are `checkpoints/` and `outcomes/` in
its directory. Each is an OCI image layout: an `oci-layout` file, an `index.json` that lists every blob for tools and
is never read to decide what a blob is, and `blobs/sha256/` holding each blob under the 64 lowercase hex digits of its
SHA-256. A blob is cited by a descriptor `{mediaType, digest, size}`, with optional string `annotations`; `urls`, `data`
and any other member are refused, and only `sha256` is used. A reader MUST check the descriptor before it opens a file,
follow no link below the store's root, accept only a regular file with one link whose size equals the descriptor's
before it reads a byte, read exactly that many bytes, and compare their SHA-256 with the descriptor before any parser
sees them. A descriptor is taken only from a document the bundle's digest binds, or from a record whose digests a
trusted head binds; never from the store itself.

**The clone's identity.** `cloneId` is the digest of the canonical JSON object below, recorded when the clone
starts. The head never reads it, so two clones of the same world have the same head and different identities, and a
sink never mixes them.

```json
{"clone":"sha256:… (the digest of spec.clone)","nonce":"… (32 random bytes, in hex)","planDigest":"sha256:…"}
```

## RFC-04, amended: a budget window for clones

RFC-04's decision stays a pure function of its inputs. For a clone, the caller adds what has been spent in the current
budget window:

```json
{"model":"local/your-slm@sha256:…","purpose":"…","tokens":600,"useCase":"synthetic-scenario","window":{"spent":3400}}
```

- `window.spent` is a JSON integer from zero, the tokens already charged in this window by every skill's calls, charged
  in the clone's canonical call order and never in the order calls finish. A malformed `window` is `INVALID_REQUEST`.
- After `TOKEN_BUDGET_EXCEEDED`, a new last check, `WINDOW_BUDGET_EXCEEDED`, denies a call when `window.spent +
  tokens` exceeds the policy's `tokenBudget`. The decision of an allowed call with a window reports `windowRemaining`.
- A skill's `tokenBudget` keeps capping each call through `effectiveBudget`, as it does today; the policy's
  `tokenBudget` now also caps each window's total.
- A request without `window` is decided exactly as under 0.5.x, so every published vector keeps its result, and 0.6.0
  adds vectors for the window.
- The reference gate, `flux_spec.enforce` and `scripts/enforce.py`, gains the check in 0.6.0 with those vectors, so an
  implementation that delegates its decision, as the FLUX engine does, inherits it.

A validator also checks, offline, that the calls a bundle schedules in any one window can fit it: the per-call caps of
every call due in a window must sum to at most the policy's `tokenBudget`.

## What a 0.6.0 validator checks

- `clock.tick` is a fixed-length duration.
- Each of `clone.streams` names an emit of the Simulation.
- Each key of `clone.open` starts with an emit's `exposeId`; each bound has one form, `times` holding `"1"` with its
  low end at or below its high end, or caps at or above zero; `by` names declared columns; `window` is a whole number
  of ticks.
- `clone.agentic` appears only with `fidelity: agentic`; its endpoint is a literal loopback address; each `skill` names
  one of `skills[]`; `budgetWindow` is present; each `every` and the `budgetWindow` are whole numbers of ticks; the scheduled calls fit each
  window.
- `notes` is a string or a descriptor of the stated shape.

## Security considerations

| Boundary | Threat | What the record does | How a verifier checks it |
|---|---|---|---|
| The record and its reader | A changed leaf, stream file or entry | the head binds every leaf, and each leaf binds its streams and entries | recompute the head; compare with one taken from a trusted channel |
| The checkpoint | A forged checkpoint forges a continuation | a checkpoint is a cache, never evidence; the stored body is checked by size and digest first, and a stated plain size above the reader's own ceiling is refused before inflation, since the header is not bound | resume from genesis across a trust boundary |
| The entries log | An entry outside its bounds, backdated, or ranked by its author | `open` bounds and caps for every author, checked at acceptance; `from`, `author` and `seq` set by the implementation | replay with the log and compare heads |
| A content store | A swapped, truncated or oversized blob, or a link out of the store | size, then digest, before any parse; no link followed; descriptors only from bound records | read every blob as the rules above say |
| The model server | Prompt injection, another process on the loopback port, an answer never recorded | a model's output is only a checked proposal; loopback only; every outcome stored and bound before use | replay offline; a missing outcome refuses |
| The sinks | Two clones mixed in one destination | a clone identity with a nonce | compare `cloneId` with each record's destination |

## Compatibility

All of it is additive. A 0.5.x document has no `clock` or `clone` and is decided, validated and digested as before.
RFC-04's vectors keep their results, and the new check runs only when a request carries a `window`.

## Open questions

- Hosted endpoints, through an allowlist with pinned certificates: deferred to a later RFC.
- A standard vocabulary for `open` paths across implementations: each implementation names its own today.
