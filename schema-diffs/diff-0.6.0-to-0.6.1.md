# FLUX Schema Diff: 0.6.0 → 0.6.1

**The FLUX schema only widens its window; the FLUID 0.7.7 preview moves to
forge-cli v0.50.1.** Every FLUX document that validated under 0.6.0 validates
under 0.6.1 (regression-asserted). The preview's new pin accepts what the old
pin refused and refuses five things the old pin accepted, so a bundle with a
0.7.7 contract can change result. Under VERSIONING.md (FLUID previews), a pin
move ships in a specification release with this note, and it does not reset
the window.

## The FLUID 0.7.7 preview

- `vendor/fluid-preview/fluid-schema-0.7.7.json` moves from
  `Agenticstiger/forge-cli` commit `25581199` to
  `0783792192a867636f0a8bcd3a20525a702ee61e`, the commit of forge-cli
  v0.50.1, sha256
  `60175121353a57d15e6f2b64a192eb30b04cb5fbd3e137f16dbdfde3b9722ca7`
  (`vendor/fluid-preview/pins.json`). It was re-pinned with
  `scripts/sync-fluid-preview.py --repin 0.7.7 0783792`, and CI still
  re-creates the file from its pin and fails on any byte difference.
- These forge-cli changes reach the vendored schema:
  - forge-cli #1217: a contract may state its own `version`, a semantic
    version.
  - forge-cli #1220, #1242 and #1249: an expose's `policy.privacy` may carry a
    `contributorKey`; a `masking` rule may use the strategies `scale`, `shift`
    and `permute`, with the `params` they take (`family`, `minPercent`,
    `maxPercent`, `minDays`, `maxDays`, `secretEnv`, `secretKeyring`); and the
    names of a secret variable and of a keyring entry follow a rule.
  - forge-cli #1255: a consumer may carry an `audience` (`internal` or
    `external`) and a `clearance` (one of four levels, from `public` to
    `restricted`), and `policy.privacy` may carry `sensitiveSums` (`suppress`
    or `perturb`) and a `perturbation` (`groupBy`, `basePercent`, and one of
    `secretEnv` and `secretKeyring`). Each of `perturbation` and
    `sensitiveSums: perturb` needs the other.
  - forge-cli #1279: a data-quality rule may be of type `condition`, with a
    `check` (required), a `when` and a `group` (`by`, `orderBy`,
    `summaries`); an expose may carry a `producer`, which says that something
    outside the build writes its records; a binding's `properties.topic` is
    typed, whatever the binding's platform; an Airflow orchestration's
    `taskRunner` is typed; `saltEnv` and `keyEnv` take a name that starts with
    `FLUID_PII_`; and a semantic version is at most 256 characters.
  - forge-cli #1184: descriptions only.

## What 0.6.0 accepted that 0.6.1 refuses

Each of these validated under 0.6.0 and fails under 0.6.1 with
`fails FLUID 0.7.7 (preview): <path>: ...`:

| Contract | Why the new pin refuses it | Write instead |
|---|---|---|
| A masking rule whose `params` holds `minPercent` outside 5 to 99, `maxPercent` from 100 or below 15, `minDays` outside 3 to 3649, `maxDays` outside 60 to 3650, or a `family` that is not a letter followed by up to 62 letters, digits or underscores; a value of another type for any of these; a `secretEnv` that is not `FLUID_DISTORTION_` followed by 1 to 100 of `A-Z0-9_`; or a `secretKeyring` that is not `distortion.` followed by 1 to 117 of `A-Za-z0-9_.:-`. The old pin took any value under any strategy | the masking rule types these parameters, and a secret may only come from the names reserved for it | a value inside the bound, and a variable or keyring entry with the reserved prefix |
| A masking rule's `params.saltEnv` or `params.keyEnv` that is not `FLUID_PII_` followed by 1 to 118 of `A-Z0-9_`. The old pin took any upper-case name of up to 128 characters | the environment also holds the operator's other credentials, so these names have their own namespace | a variable named `FLUID_PII_...` |
| A binding's `properties.topic`, whatever the binding's platform, that is not an object, has no `partitions` (an integer from 1), has a `replicationFactor` that is not -1 or an integer from 1, a `cleanupPolicy` outside `delete`, `compact` and `compact,delete`, a `key` that is empty or repeats a column, a `config` with a value that is not a string, or a member besides `partitions`, `replicationFactor`, `cleanupPolicy`, `key` and `config` | the topic block is typed | an object that follows those rules, with any other setting under `config` |
| An Airflow orchestration's `taskRunner` that is not an object, has a `kind` other than `bash`, `container` or `kubernetes`, has an `image` that is not a lower-case name pinned by `@sha256:` and 64 lower-case hex digits (a tag may come before the digest) or is longer than 255 characters, a `release` that is not an absolute path of one segment or more and at most 512 characters, whose segments hold only letters, digits, `_`, `.` and `-` and do not start with `.` or `-`, an `image` or `release` without a `kind` of `container` or `kubernetes`, or a member besides `kind`, `image` and `release` | the task runner is typed | an object that follows those rules |
| A semantic version of more than 256 characters (an expose's `version`, a consumed product's `contractVersion`, a model's `version`) | length cap | a shorter version |

The refusal names the path: for example
`$.exposes[0].policy.privacy.masking[0].params.saltEnv`,
`$.exposes[0].binding.properties.topic`, `$.orchestration.airflow.taskRunner`
or `$.exposes[0].version`. A contract that declares a FLUID release, 0.7.3 to
0.7.6, is unaffected: those files are vendored unchanged.

## Envelope / window

- `fluxVersion` enum widens to
  `["0.3.0", "0.4.0", "0.4.1", "0.5.0", "0.5.1", "0.5.2", "0.5.3", "0.5.4", "0.5.5", "0.6.0", "0.6.1"]`.
- `$id` → `flux-schema-0.6.1.json`; `flux-schema-latest.json` aliases 0.6.1;
  UI hints regenerate as `flux-ui-hints-0.6.1.json`.
- `Simulation.emits[].fluidVersion` is unchanged:
  `["0.7.3", "0.7.4", "0.7.5", "0.7.6", "0.7.7"]`, and only the exact pin
  `"0.7.7"` selects the preview.
- `flux-enforcement-0.6.0.json` and `flux-manifest-0.5.0.json` are unchanged:
  0.6.1 changes no enforcement or bundle contract.

## Compatibility

- `flux-schema-0.6.0.json` is immutable and refuses `fluxVersion: "0.6.1"`,
  and the two files differ in their id, the version their description names
  and the window alone (regression-asserted).
- A bundle's 0.7.7 contracts are checked against the preview this release
  vendors, whatever `fluxVersion` its FLUX documents pin. A bundle that holds
  one of the refused forms validated under flux-spec 0.6.0 and fails under
  0.6.1; the suite asserts each refusal, and that the new pin accepts the keys
  listed above.
- `verify` re-validates a pack the same way. A pack that flux-spec 0.6.0 made
  from such a contract no longer verifies under 0.6.1: it reports
  `bundle no longer validates against flux-schema-0.6.0.json` and names the
  path (regression-asserted for a `saltEnv` of `TOWERS_SALT`). Verify that
  pack with flux-spec 0.6.0, which carries the old pin. To get a pack that
  0.6.1 verifies, fix the contract and make a new pack, whose manifest needs a
  new signature. A pack whose contracts use none of the refused forms verifies
  as before.
