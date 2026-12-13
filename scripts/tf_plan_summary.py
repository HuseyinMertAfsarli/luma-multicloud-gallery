#!/usr/bin/env python3
"""Summarize `terraform show -json` output as resource addresses and actions only.

Nothing from resource attributes, outputs or variables is ever printed, so the summary is safe for CI logs and PR
summaries. The SHA-256 over the sorted summary lines is the approval token that the apply workflow must match.
"""

import hashlib
import json
import sys


def summarize(plan: dict) -> list[str]:
    lines = []
    for change in plan.get("resource_changes", []):
        actions = change.get("change", {}).get("actions", [])
        if actions in (["no-op"], ["read"]):
            continue
        address = str(change.get("address", "?"))
        lines.append(f"{address}\t{'+'.join(actions)}")
    return sorted(lines)


def digest(lines: list[str]) -> str:
    return hashlib.sha256(("\n".join(lines) + "\n").encode()).hexdigest()


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: tf_plan_summary.py plan.json", file=sys.stderr)
        return 2
    with open(sys.argv[1], encoding="utf-8") as handle:
        lines = summarize(json.load(handle))
    counts = {"create": 0, "update": 0, "delete": 0, "replace": 0}
    for line in lines:
        actions = line.split("\t", 1)[1]
        if actions in ("create+delete", "delete+create"):
            counts["replace"] += 1
        elif actions == "create":
            counts["create"] += 1
        elif actions == "update":
            counts["update"] += 1
        elif actions == "delete":
            counts["delete"] += 1
    print(f"changes: {len(lines)} (create {counts['create']}, update {counts['update']}, "
          f"delete {counts['delete']}, replace {counts['replace']})")
    for line in lines:
        print(line.replace("\t", "  "))
    print(f"summary-sha256: {digest(lines)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
