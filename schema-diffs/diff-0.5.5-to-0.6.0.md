# FLUX Schema Diff: 0.5.5 → 0.6.0

**Additive: a Simulation gains `spec.clock` and `spec.clone`, and the
enforcement contract gains a budget window.** Every FLUX document that
validated under 0.5.5 validates under 0.6.0 (regression-asserted): the 0.6.0
file differs from 0.5.5 in its `$id`, the version its description names, the
`fluxVersion` window, and the two new members of the Simulation spec with the
definitions they use. A request without a window is decided exactly as under
0.5.5. The FLUID 0.7.7 preview moves to a newer pin, which only adds: every
0.7.7 contract the old pin accepted is accepted.

## `flux-schema-0.6.0.json`

- `$id` → `.../flux-schema-0.6.0.json`; `fluxVersion` enum widens to
  `["0.3.0", "0.4.0", "0.4.1", "0.5.0", "0.5.1", "0.5.2", "0.5.3", "0.5.4", "0.5.5", "0.6.0"]`.
- `Simulation.spec.clock` (new, closed): `tick`, an ISO 8601 duration of whole
  days, hours, minutes and seconds. The pattern is
  `^P(?=[0-9T])(?:[0-9]+D)?(?:T(?=[0-9])(?:[0-9]+H)?(?:[0-9]+M)?(?:[0-9]+S)?)?$`,
  which accepts `P1D`, `PT6H`, `P1DT12H`, `PT30M` and `PT45S` and refuses a
  year, month or week, a fraction, a sign, a bare `P` and a bare `T`.
- `Simulation.spec.clone` (new, closed):
  - `streams` (required): a non-empty list of distinct non-empty strings.
  - `window` (optional): the same duration form; `P7D` when absent.
  - `open` (optional): keys of the form `<exposeId>.<path>`; each value is a
    closed object with `times` (exactly two decimal strings), `klPerDecision`
    and `klPerWindow` (decimal strings) and `by` (distinct column names).
  - `agentic` (optional, closed, no default): `endpoint` (required,
    `http://127.0.0.1:<port>` or `http://[::1]:<port>`, port 1 to 65535, no
    path), `budgetWindow` (required, a duration) and the optional roles
    `scenario`, `archetype` and `text`. A role is a closed object with `skill`
    and `every` (required), `by` (distinct column names) and `notes` (a string,
    or a descriptor of a `text/markdown` blob with a `sha256:` digest and a
    size from zero).
- A Simulation whose `clone` carries `agentic` must set `fidelity: agentic`
  (schema-enforced). Without a `fidelity` it is `deterministic`, so it is
  refused.
- New `$defs`: `tickDuration`, `decimalString` (`^(0|[1-9][0-9]*)(\.[0-9]+)?$`)
  and `blobDescriptor`.
- `flux-schema-latest.json` aliases 0.6.0; the UI hints regenerate as
  `flux-ui-hints-0.6.0.json`.

## `flux-enforcement-0.6.0.json`

- An enforcement request gains an optional `window`, a closed object with one required
  member, `spent`, an integer from zero to 2^53-1.
- The decision gains an optional `windowRemaining`, an integer from zero, and
  its `reasonCode` enum gains `WINDOW_BUDGET_EXCEEDED` as the last value.
- The check order is as before with one new last check: after
  `TOKEN_BUDGET_EXCEEDED`, a request that carries a `window` is denied with
  `WINDOW_BUDGET_EXCEEDED` when `window.spent + tokens` exceeds the policy's
  `tokenBudget`. It is the policy's budget, not the effective one: a skill's
  budget still caps each call, and the policy's caps each window's total.
- An allowed call that carried a window reports
  `windowRemaining = tokenBudget - (spent + tokens)`.
- A malformed `window` (negative, a fraction, a boolean, text, a member besides
  `spent`, above 2^53-1) is `INVALID_REQUEST`.
- A request that already carried a `window` member was outside the closed
  0.5.0 request schema, and a 0.5.x gate ignored the member. Under 0.6.0 it is
  validated and enforced: a malformed one is `INVALID_REQUEST`, and a
  well-formed one can be denied with `WINDOW_BUDGET_EXCEEDED`.
- `flux-enforcement-0.5.0.json` stays as published.

## Validator and reference gate

- `flux_spec.validate` adds `check_clone`: streams are emits; `open` keys start
  with an emit's `exposeId` and a dot; each bound has one form (`times` that
  hold `"1"` with the low end not above the high end, or caps);
  `window`, each `every` and `budgetWindow` are whole numbers of ticks (the
  tick is `P1D` when `clock` is absent); each role's `skill` is the `name` of
  one of the document's `skills[]`; and the calls scheduled in a budget window
  can fit it. The count is `ceil(budgetWindow / every)` per role present, at
  the per-call cap `flux_spec.enforce.effective_budget` gives. It is a lower
  bound: a role's `by` groups come from data and are not multiplied in, the
  refusal says "at least N calls", and a pass never claims that a window fits.
  Each `by` entry, of an `open` parameter or of a role, names a column the
  emit's FLUID expose declares in `contract.schema[]`, checked when the expose
  declares its columns. Without a `window`, the `P7D` default must also be a
  whole number of ticks.
- `flux_spec.enforce` and `scripts/enforce.py` implement the window.
  `tests/enforcement-vectors.json` moves to `vectorsVersion` 0.6.0; its 37
  vectors are unchanged and 18 new ones cover the window.

## The FLUID 0.7.7 preview

- `vendor/fluid-preview/fluid-schema-0.7.7.json` moves from
  `Agenticstiger/forge-cli` commit `471c2602bfb1649044fc58fcf2cd0115fa2b6028`
  to `25581199579097d61ed0d79fc3ea04e4893d8341`, sha256
  `866455c0a581e39ecab627f28d8d59764f28814f6ef646c3c7e8d6c437e33627`
  (`vendor/fluid-preview/pins.json`). It was re-pinned with
  `scripts/sync-fluid-preview.py --repin`, and CI still re-creates the file
  from its pin and fails on any byte difference.
- One forge-cli change reaches the vendored schema, forge-cli #1177
  (`25581199`), and it only adds:
  - a relationship may carry `minChildren`, the least number of rows of the
    declaring expose that each row of the target has (an integer from 0, 0
    by default);
  - a natural entity's `lifecycle` may carry `transitions`, the
    `{column, from, to}` moves a tracked column may make between consecutive
    versions;
  - a contract may carry a top-level `privacy` block, the owner's rules for a
    release of its records: the privacy `unit` (an expose and an optional key
    column), `maxRho` (above 0, at most 1), `formalDpRequired`, `minimumCell`
    (at least 10) and `sensitiveColumns`.
- Every 0.7.7 contract the old pin accepted is accepted, so the move refuses
  no pack that 0.5.5 made. It does not reset the window (VERSIONING.md,
  FLUID previews). The regression suite gains 10 preview checks: five forms
  the new pin accepts and the old one refused, and five it refuses and says
  where.
