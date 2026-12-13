"""Print only resource addresses and actions from a successful mocked Terraform plan."""

import json
import sys
from collections import Counter
from pathlib import Path

from tf_plan_summary import summarize


def report(root, fixture, events):
    if any(event["type"] == "test_state" for event in events):
        raise ValueError("Fixture execution included an apply operation")
    totals = [event["test_summary"] for event in events if event["type"] == "test_summary"]
    if len(totals) != 1 or totals[0]["status"] != "pass" or not totals[0]["passed"]:
        raise ValueError("Fixture tests did not pass")
    plans = [event["test_plan"] for event in events
             if event["type"] == "test_plan" and event.get("@testrun") == fixture]
    if len(plans) != 1:
        raise ValueError(f"Expected exactly one mocked plan for {fixture}")
    changes = [line.split("\t", 1) for line in summarize(plans[0])]
    counts = Counter(action for _, action in changes)
    replacements = counts["delete+create"] + counts["create+delete"]
    print(f"### Terraform fixture plan — `{root}`")
    print("\nMocked providers and isolated empty test state. Production drift is verified separately.")
    print(f"\n**{counts['create']} add, {counts['update']} change, "
          f"{counts['delete']} destroy, {replacements} replace**")
    print(f"\nFixture `{fixture}`. {totals[0]['passed']} fixture checks passed.\n")
    for address, action in changes:
        print(f"- `{action}` `{address}`")


if __name__ == "__main__":
    root, fixture, path = sys.argv[1:]
    try:
        report(root, fixture, [json.loads(line) for line in Path(path).read_text(encoding="utf-8").splitlines()])
    except (KeyError, ValueError) as error:
        raise SystemExit(f"Fixture summary failed: {error}") from error
