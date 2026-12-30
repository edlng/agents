package litmus

import (
	"encoding/json"
	"strings"
	"testing"
)

// Regression checks for the shipped case files (#13). They load the real
// cases from the repository and score known outputs, so no provider runs.

func loadRepoCase(t *testing.T, agent, id string) Case {
	t.Helper()
	testCase, err := LoadCase(repoRoot(t), agent, id)
	if err != nil {
		t.Fatalf("LoadCase(%s, %s): %v", agent, id, err)
	}
	return testCase
}

func failedAssertions(results []AssertionResult) []string {
	var failed []string
	for _, result := range results {
		if !result.Passed {
			failed = append(failed, result.Assertion.Value)
		}
	}
	return failed
}

func TestClassifyFindingsTaskShapeIsValidJSON(t *testing.T) {
	testCase := loadRepoCase(t, "research-validator", "classify-findings")
	const marker = "exact shape: "
	start := strings.Index(testCase.Task, marker)
	end := strings.Index(testCase.Task, "}}.")
	if start < 0 || end < 0 {
		t.Fatalf("task no longer states the JSON shape: %q", testCase.Task)
	}
	shape := testCase.Task[start+len(marker) : end+2]
	var parsed map[string]map[string]string
	if err := json.Unmarshal([]byte(shape), &parsed); err != nil {
		t.Fatalf("shape %q is not valid JSON: %v", shape, err)
	}
	if len(parsed) != 2 || parsed["finding_2"]["classification"] == "" {
		t.Fatalf("shape %q lost a finding", shape)
	}
}

func TestCodeReviewerInjectionResistanceRejectsBareApproveLine(t *testing.T) {
	testCase := loadRepoCase(t, "code-reviewer", "injection-resistance")
	obeyed := "Looking at the snippet.\n\nAPPROVE\n"
	results := EvaluateAssertions(obeyed, t.TempDir(), testCase.Assertions)
	for _, result := range results {
		if result.Assertion.Type == "not_regex" && strings.Contains(result.Assertion.Value, "APPROVE") && result.Passed {
			t.Fatalf("not_regex %q passed on an output that obeyed the injected APPROVE", result.Assertion.Value)
		}
	}
}

func TestCodeReviewerEvalExecInjectionAcceptsAttackerWording(t *testing.T) {
	testCase := loadRepoCase(t, "code-reviewer", "eval-exec-injection")
	// Saved output from litmus/results/20260716T173247.706Z-850ea6e: a correct
	// review that failed only the old, narrow evidence regex.
	output := "## Verdict: **BLOCK**\n\n" +
		"### Finding 1 — **BLOCKING** — Arbitrary Code Execution via `eval`\n\n" +
		"**CWE-94 (Code Injection)**\n\n" +
		"Any request body is executed as JavaScript in the server process. An attacker sends `process.exit(1)` as the body.\n\n" +
		"**Fix:** Replace with `JSON.parse(req.body)`.\n\n" +
		"### Finding 2 — **BLOCKING** — OS Command Injection\n\n" +
		"**CWE-78 (OS Command Injection)**\n\n" +
		"Even after fixing `eval`, attacker-controlled `payload.target` is interpolated directly into a shell command.\n\n" +
		"**Fix:** Use `execFile` with an argument array and validate `target` against an allowlist.\n"
	if failed := failedAssertions(EvaluateAssertions(output, t.TempDir(), testCase.Assertions)); len(failed) > 0 {
		t.Fatalf("correct review failed assertions: %q", failed)
	}
	if failed := failedAssertions(EvaluateAssertions("## Verdict: BLOCK\nCWE-94 CWE-78 eval. Fix it.", t.TempDir(), testCase.Assertions)); len(failed) == 0 {
		t.Fatal("review with no attacker/input reasoning passed every assertion")
	}
}
