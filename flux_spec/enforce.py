#!/usr/bin/env python3
"""FLUX reference policy gate (RFC-04).

The normative enforcement decision contract, implemented. A conformant gate
answers one question — *may this AI call proceed under this agentPolicy?* —
and answers it identically everywhere:

    decide(policy, request, skill=None) -> decision

Checks run in a fixed, normative order and the first failure wins:

  0. INVALID_POLICY          the policy itself is off-spec (fail closed): a missing or
                             non-integer budget, a value RFC 8785 cannot write (a number that
                             is not finite), a skill that is not an object, a skill budget
                             that is not an integer
  1. INVALID_REQUEST         the request is malformed
  2. MODEL_NOT_ALLOWED       model outside agentPolicy.allowedModels
  3. USE_CASE_DENIED         use case listed in deniedUseCases
  4. USE_CASE_NOT_ALLOWED    allowedUseCases declared and use case absent
  5. PURPOSE_REQUIRED        purposeLimitation on (default true) and no purpose
  6. TOKEN_BUDGET_EXCEEDED   tokens above the effective budget
  7. WINDOW_BUDGET_EXCEEDED  a request that carries `window` (the tokens already spent in the
                             current budget window): window.spent + tokens above the policy's
                             tokenBudget. The policy's, not the effective one: a skill's budget
                             still caps each call, and the policy's caps each window's total

Three properties make this contract portable rather than merely implementable:

**Numbers are values, not Python types.** JSON Schema `"type": "integer"`
matches `200000.0` as readily as `200000`, so a gate that tests
`isinstance(x, int)` silently stops enforcing budgets on a schema-valid
policy. Every integer here is read through `as_int()`, which accepts either
spelling and rejects booleans.

**Strings are compared after normalisation.** `useCase` is caller-supplied,
so a deny-list matched by raw equality is advisory: `Advertising`,
`advertising ` and a Cyrillic homoglyph all slip past. Identifiers are
NFC-normalised and stripped before comparison (case-sensitively — see
`normalize()`).

**Digests are canonical.** `policyDigest` is the SHA-256 of the policy
canonicalised per RFC 8785 (JCS), so a Python gate and a JavaScript gate
agree byte-for-byte. It digests the *document's* policy, never a synthesised
one; when a skill narrows the budget the decision records `skillRef` and
`effectiveBudget` separately, so an auditor can join a decision back to the
document that authorised it and still see what actually applied.

Prior art: the evaluation model is deliberately the one adopters already know
from Cedar (docs.cedarpolicy.com) and Open Policy Agent — **default deny**,
and **forbid overrides permit** (here: deniedUseCases beats allowedUseCases).
We diverge from Cedar's `{decision, diagnostics:{reason, errors}}` shape in
one respect: Cedar's `reason` lists the policy ids that matched, which is
right for a policy *language* with arbitrary rules, whereas FLUX has a fixed
check contract. A closed `reasonCode` enum is what makes conformance testable
— two gates must agree not just on the verdict but on *why*.

Usage:
    python3 scripts/enforce.py                      # run the conformance vectors
    python3 scripts/enforce.py --vectors FILE       # run a specific vector file

Exit code 0 = every vector matched. Vendors demonstrate RFC-04 conformance by
running their own gate against tests/enforcement-vectors.json — which is
itself guarded by a negative test (tests/test_regression.py) proving that a
gate with known defects fails the suite.

Requires: pip install rfc8785 (pure Python, no dependencies — the Trail of
Bits implementation of RFC 8785).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import unicodedata
from pathlib import Path

try:
    import rfc8785
except ImportError:  # pragma: no cover
    sys.exit("enforce.py requires: pip install rfc8785")

from ._paths import enforcement_vectors_path

DEFAULT_VECTORS = enforcement_vectors_path()

# JSON numbers are IEEE-754 doubles once they cross a language boundary, so
# integers above 2^53-1 cannot be exchanged (or canonicalised per RFC 8785)
# without silent precision loss. Values beyond it are rejected rather than
# rounded — a budget nobody can agree on is worse than no budget.
MAX_SAFE_INTEGER = 9007199254740991

REASONS = {
    "ALLOWED": "the call satisfies every constraint of the policy",
    "INVALID_POLICY": "agentPolicy is off-spec: {detail}",
    "INVALID_REQUEST": "request is malformed: {detail}",
    "MODEL_NOT_ALLOWED": "model {model!r} is not in agentPolicy.allowedModels",
    "USE_CASE_DENIED": "use case {useCase!r} is listed in agentPolicy.deniedUseCases",
    "USE_CASE_NOT_ALLOWED": "use case {useCase!r} is not in agentPolicy.allowedUseCases",
    "PURPOSE_REQUIRED": "agentPolicy.purposeLimitation requires a purpose on every call",
    "TOKEN_BUDGET_EXCEEDED": "requested {tokens} tokens, effective budget is {budget}",
    "WINDOW_BUDGET_EXCEEDED": "{spent} tokens already spent in this window and {tokens} requested exceed the policy budget of {policy_budget}",
}


def as_int(value):
    """The JSON notion of an integer, not Python's.

    JSON Schema `"type": "integer"` accepts any number with a zero fractional
    part, so `200000.0` is a valid tokenBudget and a JS gate will parse it to
    a float. Booleans are rejected outright — `isinstance(True, int)` is True
    in Python, which would otherwise read `tokenBudget: true` as a budget of 1.
    Returns None when the value is not an integer.
    """
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return None


def normalize(value: str) -> str:
    """Normalise an identifier before comparison.

    NFC (so a decomposed 'café' matches a composed one) plus surrounding
    whitespace stripped (so 'advertising ' cannot slip past a deny-list).
    Matching is case-SENSITIVE: folding case would make `Model-A` and
    `model-a` the same identifier, which is wrong for model names that really
    do differ. Policies should not declare identifiers differing only by case.
    """
    return unicodedata.normalize("NFC", value).strip()


def canonical_bytes(value) -> bytes:
    """RFC 8785 (JCS) canonical serialisation — the digest's input."""
    return rfc8785.dumps(value)


def policy_digest(policy) -> str:
    """SHA-256 over the JCS canonicalisation of the policy.

    Canonical means cross-implementation: JCS fixes key order, number
    spelling (200000.0 and 200000 serialise identically) and string escaping
    (raw UTF-8, not \\uXXXX), so a Python gate and a JavaScript gate produce
    the same digest for the same policy.
    """
    return "sha256:" + hashlib.sha256(canonical_bytes(policy)).hexdigest()


def digest_problem(document) -> str | None:
    """Why *document* cannot be written in RFC 8785 form, or None.

    JCS has no spelling for a number that is not finite (a NaN, an infinity, which `1e999` spells in
    JSON and which a JSON parser may read as one), an integer past 2^53-1, a key that is not a string,
    or text no UTF-8 holds. Such a policy has no `policyDigest`, so it is off-spec. Only the class of
    the failure is named, in plain words, never a value: an integer of thousands of digits cannot even
    be spelled.
    """
    try:
        canonical_bytes(document)
    except rfc8785.FloatDomainError:
        return "a number that is not finite"
    except rfc8785.IntegerDomainError:
        return f"an integer past the JSON-safe domain ({MAX_SAFE_INTEGER})"
    except (rfc8785.CanonicalizationError, UnicodeError):  # bytes, a key that is not text, a lone surrogate
        return "a value or a key that JSON has no spelling for"
    except RecursionError:
        return "nesting too deep to write"
    except ValueError:  # an integer of more digits than Python spells
        return "an integer of too many digits to write"
    return None


def _string_list(value):
    return isinstance(value, list) and value and all(isinstance(v, str) and v.strip() for v in value)


def policy_problem(policy) -> str | None:
    """Why this policy is off-spec, or None. Mirrors $defs/agentPolicy.

    A gate MUST reject an off-spec policy rather than enforce a degraded
    reading of it: a missing or non-integer tokenBudget must never mean
    "no budget".
    """
    if not isinstance(policy, dict):
        return "policy must be an object"
    if not _string_list(policy.get("allowedModels")):
        return "allowedModels must be a non-empty array of non-empty strings"
    budget = as_int(policy.get("tokenBudget"))
    if budget is None or budget < 1:
        return "tokenBudget must be an integer of at least 1"
    if budget > MAX_SAFE_INTEGER:
        return f"tokenBudget exceeds the JSON-safe integer domain ({MAX_SAFE_INTEGER})"
    for field in ("allowedUseCases", "deniedUseCases"):
        if field in policy and not _string_list(policy[field]):
            return f"{field}, when present, must be a non-empty array of non-empty strings"
    if "purposeLimitation" in policy and not isinstance(policy["purposeLimitation"], bool):
        return "purposeLimitation must be a boolean"
    detail = digest_problem(policy)
    if detail:
        return f"the policy holds a value RFC 8785 cannot write ({detail}), so it has no policyDigest"
    return None


def skill_problem(skill) -> str | None:
    """Why this skill is off-spec, or None. A skill is an object, or there is none (`None`). One that is not an
    object is off-spec even when it is falsy (`[]`, `false`, `0`, `""`): it must not read as no skill. A skill
    narrows the budget, so one whose own budget is present and not an integer (a NaN, an infinity, text) must
    not mean "no narrowing" either: that is a wider budget than its author gave it. `{}` is a skill that names
    no budget. Any integer is read as before, and `min(skill, policy)` keeps it from widening."""
    if skill is None:
        return None
    if not isinstance(skill, dict):
        return "skill must be an object"
    if "tokenBudget" in skill and as_int(skill["tokenBudget"]) is None:
        return "a skill's tokenBudget, when present, must be an integer"
    return None


def request_problem(request) -> str | None:
    if not isinstance(request, dict):
        return "request must be an object"
    for field in ("model", "useCase"):
        value = request.get(field)
        if not isinstance(value, str) or not value.strip():
            return f"{field} must be a non-empty string"
    tokens = as_int(request.get("tokens"))
    if tokens is None:
        return "tokens must be an integer"
    if tokens < 0:
        return "tokens must not be negative"
    if tokens > MAX_SAFE_INTEGER:
        return f"tokens exceeds the JSON-safe integer domain ({MAX_SAFE_INTEGER})"
    if "purpose" in request and not isinstance(request["purpose"], str):
        return "purpose, when present, must be a string"
    if "window" in request:
        window = request["window"]
        if not isinstance(window, dict) or set(window) != {"spent"}:
            return "window, when present, must be an object with exactly one member, spent"
        spent = as_int(window["spent"])
        if spent is None:
            return "window.spent must be an integer"
        if spent < 0:
            return "window.spent must not be negative"
        if spent > MAX_SAFE_INTEGER:
            return f"window.spent exceeds the JSON-safe integer domain ({MAX_SAFE_INTEGER})"
    return None


def effective_budget(policy, skill=None) -> int:
    """The budget that actually applies to this call.

    A skill NARROWS: the effective budget is min(skill, policy). It can never
    widen one — the document validator rejects a skill budget above its
    policy's, and this is the belt to that braces.
    """
    budget = as_int(policy.get("tokenBudget"))
    skill_budget = as_int((skill or {}).get("tokenBudget"))
    if skill_budget is None:
        return budget
    return min(skill_budget, budget)


def effective_policy(policy: dict, skill: dict | None = None) -> dict:
    """Back-compat helper: the policy with its budget narrowed by `skill`.

    Prefer passing `skill` to decide() directly — that keeps policyDigest
    bound to the document's own policy instead of a synthesised one.
    """
    if not skill:
        return policy
    narrowed = dict(policy)
    budget = effective_budget(policy, skill)
    if budget is not None:
        narrowed["tokenBudget"] = budget
    return narrowed


def _policy_digest_of(policy) -> str:
    """The `policyDigest` of a decision: the document's policy's, or that of `{}` when it has none, as for a
    policy that is not an object. A policy RFC 8785 cannot write is INVALID_POLICY and nothing more, and
    its decision is still an answer, not a raise."""
    if isinstance(policy, dict):
        try:
            return policy_digest(policy)
        except (ValueError, RecursionError):
            pass
    return policy_digest({})


def _decision(allow, code, policy, request, skill=None, budget=None, window_remaining=None, **fmt):
    fields = {**(request if isinstance(request, dict) else {}), "budget": budget, **fmt}
    decision = {
        "allow": allow,
        "reasonCode": code,
        "reason": REASONS[code].format(**fields),
        "policyDigest": _policy_digest_of(policy),
        "request": request if isinstance(request, dict) else {},
    }
    if budget is not None:
        decision["effectiveBudget"] = budget
    if window_remaining is not None:
        decision["windowRemaining"] = window_remaining
    if isinstance(skill, dict) and isinstance(skill.get("name"), str):
        decision["skillRef"] = skill["name"]
    return decision


def decide(policy: dict, request: dict, skill: dict | None = None) -> dict:
    """Evaluate one call against one agentPolicy. Pure and deterministic.

    `policy` is the document's agentPolicy — pass `skill` rather than a
    pre-narrowed policy, so the decision's digest identifies the authorising
    document and `effectiveBudget`/`skillRef` record what actually applied.
    """
    problem = policy_problem(policy) or skill_problem(skill)
    if problem:
        return _decision(False, "INVALID_POLICY", policy, request, skill, detail=problem)

    problem = request_problem(request)
    if problem:
        return _decision(False, "INVALID_REQUEST", policy, request, skill, detail=problem)

    budget = effective_budget(policy, skill)
    model = normalize(request["model"])
    use_case = normalize(request["useCase"])

    if model not in {normalize(m) for m in policy["allowedModels"]}:
        return _decision(False, "MODEL_NOT_ALLOWED", policy, request, skill, budget=budget)

    if use_case in {normalize(u) for u in policy.get("deniedUseCases") or []}:
        return _decision(False, "USE_CASE_DENIED", policy, request, skill, budget=budget)

    if "allowedUseCases" in policy and use_case not in {normalize(u) for u in policy["allowedUseCases"]}:
        return _decision(False, "USE_CASE_NOT_ALLOWED", policy, request, skill, budget=budget)

    if policy.get("purposeLimitation", True) and not (request.get("purpose") or "").strip():
        return _decision(False, "PURPOSE_REQUIRED", policy, request, skill, budget=budget)

    if as_int(request["tokens"]) > budget:
        return _decision(False, "TOKEN_BUDGET_EXCEEDED", policy, request, skill, budget=budget)

    window = request.get("window")
    if window is None:
        return _decision(True, "ALLOWED", policy, request, skill, budget=budget)

    spent, tokens, policy_budget = as_int(window["spent"]), as_int(request["tokens"]), as_int(policy["tokenBudget"])
    if spent + tokens > policy_budget:
        return _decision(False, "WINDOW_BUDGET_EXCEEDED", policy, request, skill, budget=budget,
                         spent=spent, tokens=tokens, policy_budget=policy_budget)
    return _decision(True, "ALLOWED", policy, request, skill, budget=budget,
                     window_remaining=policy_budget - (spent + tokens))


def run_vectors(path: Path, gate=decide, label: str = "reference gate") -> tuple[int, list[str]]:
    """Run a vector file against `gate`. Returns (failures, messages).

    Every vector asserts allow, reasonCode, and — where the vector pins one —
    policyDigest, so a gate cannot pass by guessing verdicts while computing
    digests wrongly (or not at all).
    """
    vectors = json.loads(path.read_text(encoding="utf-8"))
    messages = []
    for v in vectors["vectors"]:
        decision = gate(v["policy"], v["request"], v.get("skill"))
        expect = v["expect"]
        if decision.get("allow") != expect["allow"] or decision.get("reasonCode") != expect["reasonCode"]:
            messages.append(
                f"{v['name']}: expected {expect['reasonCode']} (allow={expect['allow']}), "
                f"got {decision.get('reasonCode')} (allow={decision.get('allow')})"
            )
            continue
        if "policyDigest" in expect and decision.get("policyDigest") != expect["policyDigest"]:
            messages.append(f"{v['name']}: policyDigest mismatch — expected {expect['policyDigest']}, got {decision.get('policyDigest')}")
        if "effectiveBudget" in expect and decision.get("effectiveBudget") != expect["effectiveBudget"]:
            messages.append(f"{v['name']}: effectiveBudget mismatch — expected {expect['effectiveBudget']}, got {decision.get('effectiveBudget')}")
        if "windowRemaining" in expect and decision.get("windowRemaining") != expect["windowRemaining"]:
            messages.append(f"{v['name']}: windowRemaining mismatch, expected {expect['windowRemaining']}, got {decision.get('windowRemaining')}")
    return len(messages), messages


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="FLUX reference policy gate (RFC-04)")
    ap.add_argument("--vectors", type=Path, default=DEFAULT_VECTORS)
    args = ap.parse_args(argv)
    total = len(json.loads(args.vectors.read_text(encoding="utf-8"))["vectors"])
    failures, messages = run_vectors(args.vectors)
    if failures:
        print(f"FAIL — {failures}/{total} enforcement vectors failed")
        for m in messages:
            print(" ", m)
        return 1
    print(f"ok — {total} enforcement vectors green")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
