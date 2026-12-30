---
name: photon-release-checklist
description: Audits a release or release candidate of awslabs/elasticache-integration-client (photon) against the 22-step release checklist, using the tracking issue, git history, CHANGELOG.md, CI runs, GitHub release notes, and the PyPI, npm, and Maven Central registries. Takes a version such as v1.1.0-rc.1 or v1.1.0. Use when asked to check release readiness, run or verify the release checklist, audit a photon RC or GA, or confirm every checklist step has evidence before tagging.
---

# Photon release checklist

Check one version against the release checklist and report which of its 22 steps have evidence. The source of truth is the [release checklist](https://pippin.amazon.dev/docs/QDghLZwmfCrBMu/elasticache-integration-client-release-checklist). Read it first with the Pippin MCP `pippin_get_artifact` tool and its `url` parameter. If its steps differ from the list below, follow the document and say what changed.

This skill is read-only. Do not tag, push, publish, or write to GitHub. Follow `../_shared/no-github-writes.md`. Read GitHub with `gh` and the repository with `git`.

## Input

`$ARGUMENTS` is a version such as `v1.1.0-rc.1` or `1.1.0`. If it is missing, ask for it. The checkout is `~/awslabs/photon`, and `origin` must be `awslabs/elasticache-integration-client`. Pass `-R awslabs/elasticache-integration-client` to every `gh` command, because the checkout's default repository may be a fork. Shell state does not persist between commands.

Run `git -C ~/awslabs/photon fetch origin --tags --prune`, then derive:

| Name | Example for v1.1.0-rc.1 | Rule |
|---|---|---|
| Version | `1.1.0-rc.1` | npm and Maven form |
| PyPI version | `1.1.0rc1` | `-rc.N` becomes `rcN` |
| Release branch | `release-1.1` | `release-X.Y` |
| Previous GA tag | `v1.0.0` | newest tag without `-rc` that sorts below `vX.Y.Z` (`sort -V`) |
| Type | minor | major if `X` changed, minor if `Y` changed, otherwise patch |
| Target RC tag | `v1.1.0-rc.1` | the RC named, or for a GA version the newest `vX.Y.Z-rc.N`, or the newest RC reachable from the GA tag when none has that version |
| Ref | `v1.1.0-rc.1` | the target RC tag, or `origin/release-X.Y` while that tag does not exist |

Pick the stage:

- Target RC tag does not exist. Check steps 1 to 4 against the release branch. Steps 5 to 22 are NOT DUE for an RC version. For a GA version with no RC, step 5 is FAIL.
- A GA version whose tag exists but that has no `vX.Y.Z-rc.N` tag was not released from its own RC. Some releases were cut from RCs with another version, such as `v1.0.0` from `v0.0.2-rc.5`. Find the newest RC reachable from the GA tag with `git describe --tags --abbrev=0 --match '*-rc.*' vX.Y.Z`. Use it as the target RC and say that its version differs. Step 5 is FAIL, because the GA has no RC of its own. Step 15 is FAIL if the GA commit differs from the RC commit. Check every other step as usual.
- Target RC tag exists. Check steps 1 to 14 against it. Steps 15 to 22 are NOT DUE unless the input is a GA version whose tag `vX.Y.Z` exists. Then check them too.

## Statuses

- PASS: the check ran and the checklist is met. Cite a URL, a commit, or an output line.
- FAIL: the check ran and the checklist is not met.
- EVIDENCE NEEDED: a person must do or confirm the step. Name the proof that closes it.
- NOT APPLICABLE: the version type skips the step.
- NOT DUE: the stage has not reached the step.
- NOT RUN: the check could not run. Say why.

A step that no command can check is PASS only when the tracking issue links proof and the link supports the claim. A claim without a link is EVIDENCE NEEDED.

## Tracking issue

Each release has one owner and one GitHub tracking issue. Each step in it has a status and an evidence link.

```bash
gh issue list -R awslabs/elasticache-integration-client --state all --search "X.Y.Z in:title" --json number,title,state,assignees,url
gh issue view <number> -R awslabs/elasticache-integration-client --comments
```

No issue, no assignee, or a step with no status or link is FAIL for the tracking rule. Use the issue's claims as leads. Verify them with the commands below before you count them.

## Steps 1 to 4: before the RC

1. Release branch.
   ```bash
   git -C ~/awslabs/photon ls-remote --heads origin release-X.Y
   git -C ~/awslabs/photon merge-base --is-ancestor <rc-tag> origin/release-X.Y && echo on-branch
   gh api repos/awslabs/elasticache-integration-client/rules/branches/release-X.Y --jq '.[].type'
   ```
   The branch must exist and hold the RC commit. Branch rules do not show who can push, so "only maintainers can push" is EVIDENCE NEEDED unless the rules or the issue show it.

2. Changelog.
   ```bash
   git -C ~/awslabs/photon show <ref>:CHANGELOG.md
   git -C ~/awslabs/photon log --format='%h %s' <previous-ga-tag>..<ref>
   ```
   The file must have `## X.Y.Z (YYYY-MM-DD)` and no non-empty `Unreleased` section. Take each PR number from the `(#N)` at the end of a subject. Skip `test`, `build(deps)`, `docs`, `chore`, `ci`, and .NET changes, because those are not user-facing. Every other PR needs an entry in the `X.Y.Z` section. Entries link either the PR or the issue it closes, so for a PR with no match run `gh pr view N --json title,closingIssuesReferences` and look for the issue number in the section. List the PRs that still have no entry.

3. Check for the version type.
   - Patch: for each fix PR, run `gh pr diff N --name-only`. The PR must change a test file, either a unit test or a Live CI test. A fix with no test file is FAIL. Whether the test fails without the fix is EVIDENCE NEEDED, unless the user asks you to run it on the parent commit.
   - Minor: compare the public API with the previous GA, one tool per client. Any removed or changed class, function, or type is FAIL until the changelog or the checklist owner accepts it.
     ```bash
     # Python, from ~/awslabs/photon. Exit status 1 means a breaking change.
     uvx griffe check -s python aws_elasticache_integration_client -a <previous-ga-tag> -b <ref> --verbose

     # Java. Download both jars and japicmp into a new temp directory, then compare.
     W=$(mktemp -d -t photon-api); echo "$W"
     M=https://repo1.maven.org/maven2; A=software/amazon/elasticache/aws-elasticache-integration-client
     curl -sf -o "$W/old.jar" $M/$A/<previous-version>/aws-elasticache-integration-client-<previous-version>.jar
     curl -sf -o "$W/new.jar" $M/$A/<version>/aws-elasticache-integration-client-<version>.jar
     curl -sf -o "$W/japicmp.jar" $M/com/github/siom79/japicmp/japicmp/<japicmp-release>/japicmp-<japicmp-release>-jar-with-dependencies.jar
     java -jar "$W/japicmp.jar" -o "$W/old.jar" -n "$W/new.jar" -m --ignore-missing-classes \
       --error-on-binary-incompatibility --error-on-source-incompatibility
     ```
     Read `<japicmp-release>` from `<release>` in `$M/com/github/siom79/japicmp/japicmp/maven-metadata.xml`. If the new jar is not on Maven Central yet, build it from `git archive <ref> java` with `./gradlew --no-daemon jar` in a temp directory.

     For Node.js, extract `node` at both refs with `git archive` into `$W/old` and `$W/new`, run `npm ci --ignore-scripts && npm run build` in each, and write an `api-extractor.json` in each `node` directory with `mainEntryPointFilePath` set to `<projectFolder>/dist/esm/index.d.ts`, `compiler.tsconfigFilePath` set to `<projectFolder>/tsconfig.json`, `apiReport.reportFolder` set to `<projectFolder>/api-report/`, and `docModel`, `dtsRollup`, and `tsdocMetadata` disabled. Run `npx --yes --package @microsoft/api-extractor api-extractor run --local -c api-extractor.json` in each, then `diff -ru $W/old/node/api-report $W/new/node/api-report`.

     The tools miss changed defaults. Run the command below and check that each hit is in the changelog. In 1.1.0 the Java client went from 1 to 32 connections.
     ```bash
     git -C ~/awslabs/photon diff <previous-ga-tag> <ref> -U0 -- java/src/main python/aws_elasticache_integration_client node/src | rg -i default
     ```
   - Major: every breaking change from the API diffs above must be in the changelog with a migration note.

4. New dependencies.
   ```bash
   git -C ~/awslabs/photon diff <previous-ga-tag> <ref> -- python/pyproject.toml node/package.json java/build.gradle.kts java/release.gradle.kts THIRD-PARTY-LICENSES
   ```
   List each added dependency and whether it is runtime or dev only. For each one, read its license from its registry page, check `THIRD-PARTY-LICENSES`, and look for the Amazon open source approval in the tracking issue. The approval is EVIDENCE NEEDED without a link. No new dependency is PASS.

## Steps 5 to 14: the release candidate

These repeat for each RC. Evidence for an older RC does not count.

5. RC tag and publish.
   ```bash
   git -C ~/awslabs/photon rev-list -n1 <rc-tag>
   for w in java python node; do gh run list -R awslabs/elasticache-integration-client --workflow $w-release.yml --branch <rc-tag> --json conclusion,headSha,url; done
   gh release view <rc-tag> -R awslabs/elasticache-integration-client --json isPrerelease,url
   npm view @aws-sdk/aws-elasticache-integration-client dist-tags --json
   curl -s -o /dev/null -w "pypi %{http_code}\n" https://pypi.org/pypi/aws-elasticache-integration-client/<pypi-version>/json
   curl -s -o /dev/null -w "maven %{http_code}\n" https://repo1.maven.org/maven2/software/amazon/elasticache/aws-elasticache-integration-client/<version>/aws-elasticache-integration-client-<version>.pom
   ```
   All three workflow runs must succeed on the tag commit. The GitHub release must be a prerelease. The npm `next` tag must be the RC or a later RC, and `latest` must not be an RC. PyPI and Maven must return 200.

6. Live CI on the RC commit.
   A run counts when a push or a manual run started it, because those test every client. Pull request runs test only the clients they change, so they do not count. A run tested the RC when its commit has the same trees as the RC commit for the paths that trigger Live CI. A docs-only commit therefore passes on an earlier run.
   ```bash
   C=$(git -C ~/awslabs/photon rev-parse <rc-tag>^{commit}); paths="dotnet java node python .github/workflows/live-ci.yml"
   want=$(git -C ~/awslabs/photon ls-tree $C -- $paths)
   gh run list -R awslabs/elasticache-integration-client --workflow live-ci.yml --status success --limit 100 --json event,headSha,url \
     --jq '.[] | select(.event=="push" or .event=="workflow_dispatch") | "\(.headSha) \(.url)"' |
     while read sha url; do [ "$(git -C ~/awslabs/photon ls-tree $sha -- $paths 2>/dev/null)" = "$want" ] && { echo "$url"; break; }; done
   ```
   The first line printed is the run URL. Quote it. No output is FAIL. If `.github/workflows/live-ci.yml` does not exist at the RC commit, Live CI did not exist yet, and the step is FAIL.

7. Smoke test from the registries. Look for the report in the tracking issue. If there is none, mark EVIDENCE NEEDED and name the `photon-release-test` skill. Run that skill only when the user asks, because it needs AWS credentials and a tunnel.

8. Upgrade test (patch and minor only). Look for a tracking issue note that an app on the previous release changed only its dependency version to the RC and passed the smoke test. NOT APPLICABLE for major.

9. Release notes. Fetch the body with `gh release view <rc-tag> -R awslabs/elasticache-integration-client --json body --jq .body`. Check it against the format in the checklist:
   - It uses only the sections Attention, Key Features, New Requirements, Known Issues, What's Changed, and Full Changelog, in that order, and has no empty section.
   - A patch release has only Attention and What's Changed. Key Features are for minor and major only, with a bold title and a short paragraph each.
   - Attention lists security fixes, breaking changes, and every changed default from step 3.
   - What's Changed links the `X.Y.Z` section of `CHANGELOG.md` and groups pull requests under one `<details>` block per client.
   - Full Changelog is the compare link from the previous GA tag to the RC.

   A second maintainer's review is EVIDENCE NEEDED unless the tracking issue links it.

10. Server support. Run `git -C ~/awslabs/photon log --oneline -i -E --grep='(^|[^a-z])roxy([^a-z]|$)' <previous-ga-tag>..<ref>` and `git -C ~/awslabs/photon show <ref>:CHANGELOG.md | rg -iw roxy`. Match the whole word, because "proxy" contains "roxy". A hit means the release depends on a Roxy change, and the proof is a deployment record for every region before GA. With no hit, the owner's confirmation that the server supports the release is still EVIDENCE NEEDED.

11. Bug bash (minor and major only). `gh issue list -R awslabs/elasticache-integration-client --state all --search "bug bash <version> in:title"` must find one issue for this RC. Each finding in it must be closed or listed under Known Issues in the release notes. NOT APPLICABLE for patch.

12. Performance test against the previous release (minor and major only). EVIDENCE NEEDED unless the tracking issue links the results. NOT APPLICABLE for patch.

13. AppSec review.
    - Minor and major: required.
    - Patch: required only when the fix touches auth, credentials, TLS, or request routing (which requests go to the cache and which go to DynamoDB), or adds a dependency from step 4. Find candidates with `git -C ~/awslabs/photon diff --name-only <previous-ga-tag> <ref> | rg -i "auth|credential|tls|ssl|rout|polic|token"` and by reading the fix PRs. Name each trigger you find. With no trigger, the step is NOT APPLICABLE.

    When a review is required, the proof is a link to it in the tracking issue, and it must cover this RC commit.

14. No unreviewed fixes after the RC.
    ```bash
    git -C ~/awslabs/photon log --oneline <rc-tag>..origin/release-X.Y -- java python node shared
    ```
    Any commit means a fix landed after the RC. If this is the newest RC, the step is FAIL until a new RC is tagged and steps 5 to 13 run again.

## Steps 15 to 22: the release

15. GA tag and publish. `git -C ~/awslabs/photon rev-list -n1 vX.Y.Z` must equal `rev-list -n1 <last-rc-tag>`. A different commit is FAIL. Say whether `git diff --stat <last-rc-tag> vX.Y.Z -- java python node shared` is empty. Then run the workflow loop from step 5 on `vX.Y.Z`. All three runs must succeed.

16. Registries and install. Run the PyPI and Maven `curl` checks from step 5 with the GA version. Install in a new temp directory and confirm the real GA version resolves.
    ```bash
    W=$(mktemp -d -t photon-ga); echo "$W"
    python3 -m venv "$W/py" && "$W/py/bin/pip" install -q --only-binary=:all: aws-elasticache-integration-client==X.Y.Z && "$W/py/bin/python" -I -c 'import importlib.metadata as m; print(m.version("aws-elasticache-integration-client"))'
    mkdir "$W/node" && cd "$W/node" && npm init -y >/dev/null && npm install --ignore-scripts --no-audit --no-fund @aws-sdk/aws-elasticache-integration-client@X.Y.Z && npm ls @aws-sdk/aws-elasticache-integration-client
    ```
    Check that the Maven jar URL returns 200. Remove `$W` when done, after you confirm it is the `mktemp` path.

17. npm `latest`. `npm view @aws-sdk/aws-elasticache-integration-client dist-tags.latest` must print `X.Y.Z`.

18. Brazil import. Read these pages with the internal websites MCP `ReadInternalWebsites` tool: `https://code.amazon.com/packages/Maven-software-amazon-elasticache_aws-elasticache-integration-client`, `https://code.amazon.com/packages/Python-aws-elasticache-integration-client`, and `https://npmpm.corp.amazon.com/pkg/@aws-sdk/aws-elasticache-integration-client`. A page that lists `X.Y.Z` is PASS. A page that does not list it or cannot be read is EVIDENCE NEEDED with the page URL.

19. GA release notes. `gh api repos/awslabs/elasticache-integration-client/releases/latest --jq .tag_name` must print `vX.Y.Z`. Diff the GA body against the last RC body. Only versions and links may differ, and no `rc` version or link may remain. Apply the format check from step 9.

20. Dependent docs. Look for stale version pins with `rg -n -F "<previous-version>" ~/awslabs/photon --glob '*.md' --glob '!CHANGELOG.md' --glob '!node_modules'`. If step 3 found a renamed setting or a changed default, the AWS docs update is EVIDENCE NEEDED. So are the internal examples, unless the tracking issue links the change.

21. Merge back to `main`.
    ```bash
    git -C ~/awslabs/photon fetch origin main release-X.Y
    git -C ~/awslabs/photon merge-base --is-ancestor origin/release-X.Y origin/main && echo merged
    git -C ~/awslabs/photon cherry origin/main origin/release-X.Y
    git -C ~/awslabs/photon show origin/main:CHANGELOG.md | rg -n "^## X.Y.Z"
    ```
    `merged` passes. Otherwise every `+` line from `git cherry` is a commit missing from `main`, and the step is FAIL. `main` must also have the `X.Y.Z` changelog section.

22. Announcement (minor and major only). EVIDENCE NEEDED unless the tracking issue links the internal announcement. NOT APPLICABLE for patch.

## Report

Print one report in chat. Do not post it.

1. A header with the version, stage, type, ref and commit, and tracking issue link or "none".
2. A table with one row per step, 1 to 22: number, step name, status, and the evidence or what is missing.
3. A verdict. It is READY only when no due step is FAIL, EVIDENCE NEEDED, or NOT RUN. Otherwise it is NOT READY, followed by the blockers in step order, each with the action that closes it.
4. The checks that did not run and why.

Remove every temp directory you created. Do not commit, push, or post to GitHub.
