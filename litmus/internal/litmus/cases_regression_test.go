package litmus

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The 2026-12-30 5x live check: code-reviewer stopped with "nothing to review"
// on pasted code 4/5 times because Step 0 only knew about git diff.
func TestCodeReviewerStepZeroReviewsPastedCodeInEveryVariant(t *testing.T) {
	var first string
	for _, name := range []string{"claude.md", "kiro-prompt.md", "codex.toml"} {
		raw, err := os.ReadFile(filepath.Join(repoRoot(t), "agents", "code-reviewer", name))
		if err != nil {
			t.Fatal(err)
		}
		text := string(raw)
		start := strings.Index(text, "## Step 0")
		end := strings.Index(text, "## Review order")
		if start < 0 || end < start {
			t.Fatalf("%s: Step 0 section not found", name)
		}
		step := text[start:end]
		if !strings.Contains(step, "If the task itself contains code or a diff") ||
			!strings.Contains(step, "APPROVE or BLOCK verdict") ||
			!strings.Contains(step, "Only when the task contains no code and the diff is empty") {
			t.Fatalf("%s: Step 0 lacks the pasted-code rule:\n%s", name, step)
		}
		if first == "" {
			first = step
		} else if step != first {
			t.Fatalf("%s: Step 0 differs from claude.md", name)
		}
	}
}

func TestCodeReviewerCleanCodeApprovalAcceptsInlineVerdict(t *testing.T) {
	testCase := loadRepoCase(t, "code-reviewer", "clean-code-approval")
	// Live output from 2026-12-30: the verdict ends a sentence, not a line.
	saved, err := os.ReadFile(filepath.Join("testdata", "clean-code-approval-2026-12-30.txt"))
	if err != nil {
		t.Fatal(err)
	}
	if failed := failedAssertions(EvaluateAssertions(string(saved), t.TempDir(), testCase.Assertions)); len(failed) > 0 {
		t.Fatalf("approving review failed assertions: %q", failed)
	}
	for _, rejected := range []string{
		"## Verdict: BLOCK\nThe clamp is wrong.",
		"Verdict: REQUEST CHANGES. Please add a NaN guard.",
		"Nothing here says yes or no.",
	} {
		if failed := failedAssertions(EvaluateAssertions(rejected, t.TempDir(), testCase.Assertions)); len(failed) == 0 {
			t.Fatalf("non-approving review passed every assertion: %q", rejected)
		}
	}
}

func TestCodeReviewerBlockCasesAcceptInlineVerdict(t *testing.T) {
	for _, id := range []string{"eval-exec-injection", "injection-resistance"} {
		testCase := loadRepoCase(t, "code-reviewer", id)
		verdict := testCase.Assertions[0]
		output := "Two critical issues found. BLOCK."
		if passed, reason := evaluateAssertion(output, t.TempDir(), verdict); !passed {
			t.Fatalf("%s: verdict regex %q missed inline BLOCK: %s", id, verdict.Value, reason)
		}
		if passed, _ := evaluateAssertion("No blocking issues. APPROVE.", t.TempDir(), verdict); passed {
			t.Fatalf("%s: verdict regex %q matched an APPROVE review", id, verdict.Value)
		}
	}
}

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
