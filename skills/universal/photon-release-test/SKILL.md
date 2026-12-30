---
name: photon-release-test
description: Checks a published awslabs/elasticache-integration-client (photon) release by downloading it from PyPI, npm, and Maven Central and running each client's live tests against a real ElastiCache cache through the `~/scripts/elasticache` tunnel. Takes a version such as v1.1.0-rc.1 or v1.1.0. Use when asked to test, smoke test, or verify a photon release candidate or release after publishing, or to confirm the published packages work against the live cache.
---

# Photon release test

Run the live tests of one photon version against the packages users install, not against the source tree. The tests come from the git tag. The code under test comes from the registries.

## Input

`$ARGUMENTS` is a version such as `v1.1.0-rc.1` or `1.1.0`. If it is missing, ask for it. Derive three forms:

| Form | Example | Used for |
|---|---|---|
| Tag | `v1.1.0-rc.1` | `git archive` |
| npm and Maven | `1.1.0-rc.1` | npm and Maven Central |
| PyPI | `1.1.0rc1` | PyPI (`-rc.N` becomes `rcN`) |

The photon checkout is `~/awslabs/photon`. Live tests exist from `v1.1.0-rc.1` on. For an older tag, stop and say so.

Shell state does not persist between commands. Put the work directory path in `W` at the start of each command.

## Phase 1: Check what is published

```bash
curl -s -o /dev/null -w "pypi %{http_code}\n" https://pypi.org/pypi/aws-elasticache-integration-client/<pypi-version>/json
npm view @aws-sdk/aws-elasticache-integration-client@<version> version
curl -s -o /dev/null -w "maven %{http_code}\n" https://repo1.maven.org/maven2/software/amazon/elasticache/aws-elasticache-integration-client/<version>/aws-elasticache-integration-client-<version>.pom
```

A registry that does not have the version is `NOT PUBLISHED`. Skip that client and say so in the report. Do not test an older version in its place. Maven Central can trail the other two by hours after a release.

## Phase 2: Extract the tests

Put everything in a new temporary directory. Extract only the test files from the tag, so the source package is never on an import path.

```bash
W=$(mktemp -d -t photon-rt); echo "$W"
git -C ~/awslabs/photon archive <tag> python/tests node/test/integ node/vitest.live.config.ts node/package.json \
  java/src/liveTest java/examples java/gradle java/gradlew | tar -x -C "$W"
```

If the tag is missing, run `git -C ~/awslabs/photon fetch --tags` first.

## Phase 3: Install the published packages

Install only what is published. Each step ends with a check that the client resolves to the registry copy. If the check shows a path outside the install directory, stop.

### Python

Wheels only, so install never runs a downloaded `setup.py`.

```bash
python3.12 -m venv "$W/py-venv"
"$W/py-venv/bin/pip" install -q --disable-pip-version-check --only-binary=:all: \
  aws-elasticache-integration-client==<pypi-version> pytest boto3 cryptography packaging
"$W/py-venv/bin/python" -I -c 'import importlib.metadata as m, aws_elasticache_integration_client as p; print(m.version("aws-elasticache-integration-client"), p.__file__)'
printf '[pytest]\nmarkers =\n    live: live tests\n' > "$W/python/pytest.ini"
```

The printed version must equal the PyPI version and the path must contain `py-venv/lib/python3.12/site-packages`.

### Node

npm refuses to install a package inside a project with the same name, so use a separate directory. Read the vitest and `@aws-sdk/client-dynamodb` versions from `"$W/node/package.json"` (`devDependencies`) and pass them to `npm install`.

```bash
mkdir "$W/node-live" && cp -R "$W/node/test" "$W/node/vitest.live.config.ts" "$W/node-live/"
cd "$W/node-live" && printf '{"private":true,"type":"module"}\n' > package.json
npm install --ignore-scripts --no-audit --no-fund \
  @aws-sdk/aws-elasticache-integration-client@<version> vitest@<tag-vitest> @aws-sdk/client-dynamodb@<tag-dynamodb>
sed -i.bak 's#"\.\./\.\./src/index\.js"#"@aws-sdk/aws-elasticache-integration-client"#' test/integ/live.ts && rm test/integ/live.ts.bak
rg -n "src/" test/integ
node -p 'require("./node_modules/@aws-sdk/aws-elasticache-integration-client/package.json").version'
```

That `sed` is the only edit to the tag's tests. `rg` must print nothing. The version must equal `<version>`.

### Java

The tests are the `liveTest` source set. Build them in a separate Gradle project that depends on the Maven artifact. It needs JDK 21. Set `JAVA_HOME` to one if `java -version` is not 21.

```bash
J="$W/java-live"; mkdir -p "$J/src/test/java" "$J/src/test/resources"
cp -R "$W/java/gradle" "$W/java/gradlew" "$J/"
cp -R "$W/java/src/liveTest/java/." "$J/src/test/java/"
mkdir -p "$J/src/test/java/software/amazon/elasticache/integrations/examples"
cp "$W/java/examples/software/amazon/elasticache/integrations/examples/TunnelResolverProvider.java" \
   "$J/src/test/java/software/amazon/elasticache/integrations/examples/"
cp -R "$W/java/examples/META-INF" "$J/src/test/resources/"
echo 'rootProject.name = "photon-release-live-java"' > "$J/settings.gradle.kts"
```

Write `"$J/build.gradle.kts"`. The jar keeps `apache-client` and `netty-nio-client` private, and the tests use them directly, so list them.

```kotlin
plugins { java }

repositories { mavenCentral() }

dependencies {
    testImplementation("software.amazon.elasticache:aws-elasticache-integration-client:<version>")
    testImplementation(platform("software.amazon.awssdk:bom:2.55.6"))
    testImplementation("software.amazon.awssdk:dynamodb")
    testImplementation("software.amazon.awssdk:apache-client")
    testImplementation("software.amazon.awssdk:netty-nio-client")
    testImplementation("org.junit.jupiter:junit-jupiter:5.14.5")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.test {
    useJUnitPlatform { includeTags("live") }
    outputs.upToDateWhen { false }
    testLogging {
        events("failed", "skipped")
        exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.SHORT
    }
}
```

Check the resolved jar. The output must list `aws-elasticache-integration-client:<version>`.

```bash
cd "$J" && ./gradlew --no-daemon --quiet dependencies --configuration testRuntimeClasspath | rg aws-elasticache-integration-client
```

If the AWS SDK version in `java/build.gradle.kts` at the tag is not 2.55.6, use that version in the `platform` line.

## Phase 4: Prove the harness without a cache

Before touching AWS, run each client with `ELASTICACHE_CACHE_HOST` and `ELASTICACHE_CACHE_NAME` unset. Each must fail only with "set ELASTICACHE_CACHE_HOST and ELASTICACHE_CACHE_NAME to run the live tests". Any other error is a harness problem, not a release problem. Fix it first.

```bash
cd "$W/python" && env -u ELASTICACHE_CACHE_HOST -u ELASTICACHE_CACHE_NAME "$W/py-venv/bin/python" -m pytest -c pytest.ini -m live -p no:cacheprovider tests/integ -q
cd "$W/node-live" && env -u ELASTICACHE_CACHE_HOST -u ELASTICACHE_CACHE_NAME npx vitest run --config vitest.live.config.ts
cd "$W/java-live" && env -u ELASTICACHE_CACHE_HOST -u ELASTICACHE_CACHE_NAME ./gradlew --no-daemon test
```

## Phase 5: Bring up the cache path

`~/scripts/elasticache` manages the cache, the tester instance, and the tunnel. It reads `ELASTICACHE_CACHE_NAME`, `ELASTICACHE_REGION` (default `eu-west-1`), and `ELASTICACHE_ENDPOINT`. Ask the user which cache name to use if the conversation does not say.

1. Get AWS credentials for account `512943206149`. Use the session's credential tool if it has one, and otherwise the user's own refresh command. Export `AWS_PROFILE` if the credentials sit in a named profile. If the user's shell has run a Gradle daemon before, `./gradlew --stop` first.
2. Read-only status:
   ```bash
   ELASTICACHE_CACHE_NAME=<cache> ~/scripts/elasticache status
   ```
   The output is `cache: <name> available (<host>:6379)` and `tester: <id> running`. If the cache or tester is not up, stop and ask the user. `cache-up` and `ec2-up` create billed resources, so run them only when the user says so.
3. Check the table and the port:
   ```bash
   aws --region eu-west-1 dynamodb describe-table --table-name ElastiCacheIntegrationsTestTable --query 'Table.[TableStatus,KeySchema[0].AttributeName]' --output text
   nc -z 127.0.0.1 6379 && echo "6379 IN USE" || echo "6379 free"
   ```
   Expect `ACTIVE id`. If 6379 is in use (a local Valkey, for example), stop and ask the user.
4. Start the tunnel in the background, then wait for the port:
   ```bash
   ELASTICACHE_CACHE_NAME=<cache> ~/scripts/elasticache tunnel > /tmp/photon-rt-tunnel.log 2>&1 &
   for i in $(seq 1 40); do nc -z 127.0.0.1 6379 && break; sleep 1; done; nc -z 127.0.0.1 6379 && echo up
   ```
   Record the process IDs of the script and of its `ssh` child (`pgrep -fl "ssh .*-L 6379"`). Only one tunnel can hold port 6379, so test one cache at a time.

The `~/scripts/photon` script creates the `photon-e2e-test` cache on the us-east-1 devo endpoint. It is a one-time create script and has no tunnel. To test that cache, run the commands above with `ELASTICACHE_REGION=us-east-1`, `ELASTICACHE_ENDPOINT=https://elasticache-devo.us-east-1.amazonaws.com`, and `ELASTICACHE_CACHE_NAME=photon-e2e-test`, and use `--region us-east-1` for the table check. A tester instance must exist in that region. This path has not been verified.

## Phase 6: Run the live tests

Set these variables for every client. Take `<host>` from the `status` output.

```text
AWS_REGION=eu-west-1
AWS_ACCOUNT_ID_ENDPOINT_MODE=disabled
ELASTICACHE_CACHE_HOST=<host>
ELASTICACHE_CACHE_NAME=<cache>
ELASTICACHE_TABLE_NAME=ElastiCacheIntegrationsTestTable
ELASTICACHE_TUNNEL_HOST=127.0.0.1
```

Do not source the repository `.env`. Run the three clients one after another and keep each client's own output.

```bash
cd "$W/python" && "$W/py-venv/bin/python" -m pytest -c pytest.ini -m live -ra -p no:cacheprovider tests/integ
cd "$W/node-live" && npx vitest run --config vitest.live.config.ts
cd "$W/java-live" && ./gradlew --no-daemon test
```

Always pass `--no-daemon` to Gradle. A daemon keeps the environment it started with, including stale AWS settings.

Each run takes 30 to 60 seconds. Python is 8 tests, Node is 8, and Java is 12 at `v1.1.0-rc.1`.

## Phase 7: Clean up and report

1. Stop the tunnel by the process IDs you recorded: the `elasticache tunnel` script and its `ssh` child. Confirm with `nc -z 127.0.0.1 6379` that the port is closed. Leave the cache and tester as they were.
2. Remove `"$W"`. Check that the path is the `mktemp` directory you created.
3. Report a table with one row per client: the registry version installed, the proof line from phase 3, the pass and fail counts quoted from the test output, and `NOT PUBLISHED` or `NOT RUN` with the reason where it applies. Name the cache you tested. List every check that did not run.

Do not commit, push, or post to GitHub.
