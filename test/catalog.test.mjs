import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  buildInstallSet,
  loadCatalog,
  loadModelPolicy,
  parseClaudeAgent,
  parseCodexAgent,
  sha256,
  validateCatalog,
} from '../scripts/catalog-lib.mjs';

const POLICY = {
  minimumClaudeEffort: 'medium',
  profiles: {
    haiku: {
      claude: { model: 'haiku', effort: 'medium' },
      codex: { model: 'openai.gpt-5.6-luna', effort: 'xhigh' },
    },
    sonnet: {
      claude: { model: 'sonnet', effort: 'medium' },
      codex: { model: 'openai.gpt-5.6-luna', effort: 'xhigh' },
    },
    opus: {
      claude: { model: 'opus', effort: 'medium' },
      codex: { model: 'openai.gpt-6.1-sol', effort: 'high' },
    },
  },
};

const DESCRIPTION = 'Worker agent that executes one scoped implementation task.';
const REPOSITORY_ROOT = fileURLToPath(new URL('..', import.meta.url));
const execFileAsync = promisify(execFile);

const AGENT_MATRIX = [
  ['builder', 'implementation', 'sonnet', 'workspace-write'],
  ['code-reviewer', 'quality-assurance', 'sonnet', 'read-only'],
  ['explore', 'research', 'haiku', 'read-only'],
  ['photon-lead', 'orchestration', 'opus', 'workspace-write'],
  ['research-validator', 'research', 'sonnet', 'read-only'],
  ['researcher', 'research', 'sonnet', 'read-only'],
  ['tester', 'quality-assurance', 'sonnet', 'workspace-write'],
  ['validator', 'quality-assurance', 'opus', 'read-only'],
].map(([name, category, profile, sandbox]) => ({
  name,
  category,
  profile,
  sandbox,
}));


const UNIVERSAL_SKILL_NAMES = [
  'benchmark-checklist',
  'blast-radius',
  'bro',
  'code-review-excellence',
  'code-review-excellence-2-beta',
  'correct',
  'crash-course',
  'create-verification-skill',
  'daily-log',
  'how',
  'implement-task',
  'in-your-own-words',
  'photon-release-checklist',
  'photon-release-test',
  'pr-comment-humanizer',
  'principle-attack-the-premise',
  'principle-boundary-discipline',
  'principle-encode-lessons-in-structure',
  'principle-explain-the-number',
  'principle-fix-root-causes',
  'principle-guard-the-context-window',
  'principle-make-operations-idempotent',
  'principle-migrate-callers-then-delete-legacy-apis',
  'principle-minimize-reader-load',
  'principle-model-the-domain',
  'principle-prove-it-works',
  'principle-separate-before-serializing-shared-state',
  'principle-sequence-verifiable-units',
  'principle-subtract-before-you-add',
  'principle-test-behavior-not-implementation',
  'principle-type-system-discipline',
  'reflect',
  'reframe',
  'review-addressed-comments',
  'review-code',
  'review-pr',
  'review-pr-2-beta',
  'sharpen',
  'show-me-your-work',
  'simple-code',
  'tdd',
  'teach',
  'technical-writing',
  'unslop',
  'update-skill',
  'update-sysprompts',
  'why',
  'write-issue',
  'write-pr',
  'write-pr-comments',
];

const SUPERPOWERS_SKILL_NAMES = new Set([
  'brainstorming',
  'dispatching-parallel-agents',
  'executing-plans',
  'finishing-a-development-branch',
  'receiving-code-review',
  'requesting-code-review',
  'subagent-driven-development',
  'systematic-debugging',
  'test-driven-development',
  'using-git-worktrees',
  'using-superpowers',
  'verification-before-completion',
  'writing-plans',
  'writing-skills',
]);

const UNIVERSAL_SOURCE_SNAPSHOT = [
  'benchmark-checklist/SKILL.md e3044e7c8f6c8e1d182a462d77f18fdae69ae1d3d5f31dd6b82886586ca7f950 0644',
  'blast-radius/SKILL.md e15ce604ed5202c0750c344972d1c7d1c9f6deecbb6b7d968d357e5085d16b3d 0644',
  'bro/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'bro/SKILL.md b5fc2e7aefd02794dc5775c12ecac73aff97b318054fdd0b20d1fe81a5eb0e60 0644',
  'code-review-excellence/SKILL.md 464ce0078951cdb318fa4ebb1ac307f391b1f0acdc8cbba90b14071bdf68058f 0644',
  'code-review-excellence-2-beta/SKILL.md f3fd0ddeefbd7d066e65f3d247a994708a4dc136b445767441af003c37946a13 0644',
  'correct/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'correct/SKILL.md e347045d00c967a0b831ef883cc6ac79d21329aa10b5968637df95de7febf0ba 0644',
  'crash-course/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'crash-course/SKILL.md 4f379d601320cf816ab26d33e84d8fc943e0b1304677388f74f00cf783ea9620 0644',
  'create-verification-skill/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'create-verification-skill/references/feature-map-example/create-note.md 644a44c74f35d38c2feb7cd05a0121fdebbb623e8dc376c185b565a581d1ccf7 0644',
  'create-verification-skill/references/feature-map-example/README.md cb7bd782cf89968a4ba3d58a5151db837430db92d19a6f52a906973b77b516ba 0644',
  'create-verification-skill/references/feature-map-example/search.md 6e87b9e7f2791a7776ba1bb83f371cd285c306c67f19d245cc4dd6ca3015c823 0644',
  'create-verification-skill/SKILL.md 42bcc2f39cddea7d824de8656d500bbbd203d4d83c91d1851eed602d0a79e4ad 0644',
  'daily-log/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'daily-log/SKILL.md e99989f84cbcead8a285c40c53812a82f55fb8c59d5f1d840a1cc904826740df 0644',
  'how/SKILL.md 7825a1d0642e014419cb69127d86811df28af2bb7121b3ee015b386f5b63a56b 0644',
  'implement-task/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'implement-task/SKILL.md 3cd80214c9dfdbf5fdc3ac6e5eed29b4905c54400159b604079e240bcf01e785 0644',
  'in-your-own-words/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'in-your-own-words/SKILL.md fa8ba74e27d7be371dc270ec78bbf816411477d0dfab185356c861ac8dd413ad 0644',
  'photon-release-checklist/SKILL.md 739e8fff36c9ee971ddf0bec756f8f382e0a444240d2d107ab66b3e2ba6a7b07 0644',
  'photon-release-test/SKILL.md 7f72569720af847e931fb168cd28148e586da32bcdab67bb69b5cd0614532abc 0644',
  'pr-comment-humanizer/SKILL.md fb081f54e0c316b0af7e395e22f2ea5f9161b684124731d1656c48ae434ad06b 0644',
  'principle-attack-the-premise/SKILL.md 761024a26ce97aa9d4c46647782c8fe852eadb7ef0c9a431d93ac74515340b62 0644',
  'principle-boundary-discipline/SKILL.md 24084192288cad748db09422cc14e6e0f1fb8ae10980762e7bc5ab8e60e35425 0644',
  'principle-encode-lessons-in-structure/SKILL.md d10983ec0f3637b6e114ed25dc0f6720a40f302e2165223a17ee2372b46afc68 0644',
  'principle-explain-the-number/SKILL.md e508ed2f14fbc6d42a32104f00f1971779c83a23b6fc7a9bab129748f241d3fd 0644',
  'principle-fix-root-causes/SKILL.md 2bb6dd9bd6afccd92637cb75a741d9947b74256cf45ec2cbb85d2deb316d0fa0 0644',
  'principle-guard-the-context-window/SKILL.md 478752e80498d65c173f52c95db65322bbc98fb31139e406e160e54a5a11aa2b 0644',
  'principle-make-operations-idempotent/SKILL.md 34b1bda3af25110e605180b33969d7b3325c5d4b058f8c46e71c335091c9a657 0644',
  'principle-migrate-callers-then-delete-legacy-apis/SKILL.md 2ff80e862a031367ac20893b5e301162bb0185fcb062da237f640e10e2dfbb0f 0644',
  'principle-minimize-reader-load/SKILL.md 9377c44dc5de552a0ac97f5d103f8a15c5eec3b3e25b901bf774febe3ce7ee43 0644',
  'principle-model-the-domain/SKILL.md c366865864dbc04e1f51c7ad72b3d8b5f5d6527297018a8ccf4b280e0216c99a 0644',
  'principle-prove-it-works/SKILL.md 9e98946591ea63763d4fca5b095654bb067f37d8b5691835d1d031f8ff3c0f60 0644',
  'principle-separate-before-serializing-shared-state/SKILL.md 62222707f2a8bef68ddb9fa540cab4fb6c562087999797cc299e44c2f1a3c4f2 0644',
  'principle-sequence-verifiable-units/SKILL.md 953ee6e690792930a03c1148a752729e232ddd88320536a6af2ef9fee0dab642 0644',
  'principle-subtract-before-you-add/SKILL.md a273e3955fc39223088149d7a1a955b5d44e143fd1d9d4c8e4945353b8b81344 0644',
  'principle-test-behavior-not-implementation/SKILL.md 1a21cc45de1abb1d16e7b8c2d1e4775afa41d4d0d370ad05fc3424f5a0597bcd 0644',
  'principle-type-system-discipline/SKILL.md 7882a9db9f51b2bdaf40ef8882eb906817cfde7b93198948bc7cbb9f89656161 0644',
  'reflect/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'reflect/SKILL.md 0dd7985618aa22b079f1d4b9b3f14ad9c056a9487e2a93fdaaed844d92855394 0644',
  'reframe/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'reframe/SKILL.md 031a86c8151da74630ca22bde9f9ec1c65e77c945640f548ec675acc069b0bc3 0644',
  'review-addressed-comments/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'review-addressed-comments/SKILL.md 25283cb89fd71a42553277c6617f14d6b2e382af157450f617414592616b8806 0644',
  'review-code/SKILL.md 97463cdb6e0885fd9c94b3c34773ca8ffb3e3de6daa5ca8c1139b8d540dd9a09 0644',
  'review-pr/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'review-pr/SKILL.md 077261c94ff76c6776b0f3c8dab1639fe8a6af2a12f09ba897fb8c4141531d9b 0644',
  'review-pr-2-beta/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'review-pr-2-beta/SKILL.md a0aa4b42f921c1a54f594ba02adb6666e7eb2c033ecc42aabac1114f247e703c 0644',
  'sharpen/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'sharpen/SKILL.md aac4f8e6a1ffd70e3763314db37d3c2eb0cfea08bc63e98907aca6dae0343031 0644',
  'show-me-your-work/references/decision-log-template.tsv 6779378006a2f5225e8c06deb84f1d913fb532041ebbb6e50d94600bfe3f4b76 0644',
  'show-me-your-work/scripts/log.sh a65a4bc5fb7cdeadbdb7b7ff1ca4682f4d9c42420942b2977cd17b46c4ac338e 0755',
  'show-me-your-work/SKILL.md 841416b161e178712173cd208fdd49e4150d1456ca25a16d7ce82f50955a98da 0644',
  'simple-code/SKILL.md 2cf5da43a16b2f9bdac976c3e8ced5b2259a322abf0def686b201e0834b8a346 0644',
  'tdd/SKILL.md c80ccd382d26288085623e307aeafa91e0a23dc36b3f64030e72793ff070037d 0644',
  'teach/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'teach/SKILL.md e9a38481991564446af177243f2b8f6cf8aaecccfce4e3ee4570075d28c416e9 0644',
  'technical-writing/SKILL.md 2a757f06b8b26c87cce4cbe28cbf45d12605b6135d2b4e0d0ae04f49c82aa290 0644',
  'unslop/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'unslop/SKILL.md f4101be8d91fce4ea2e79ed0137a93a24939f48f33119998774ba910feb93871 0644',
  'update-skill/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'update-skill/SKILL.md f203868fee98ce1c8f7879a48e17f5bf5e1cf86b07b612017731859e9b6f869f 0644',
  'update-sysprompts/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'update-sysprompts/SKILL.md 158a32405176f772b929a3e390761e540b53f4522972cec0a60cec4af9113b73 0644',
  'why/SKILL.md 621faf97e6b20448b96ba9ef98db8e55837aac1f84d487b54427446946d2bc3c 0644',
  'write-issue/SKILL.md 13868152ef77a7d3ccec6dfbed7f818998bee9e730ad2d7c49515c6a38f66f1a 0644',
  'write-pr-comments/agents/openai.yaml a1499d95abd8447558c535fe5554adcc3c9b988a0a39264a6283d430effe1e94 0644',
  'write-pr-comments/SKILL.md 278d895d740dbbd1b45e77ffa479aa0f49a31786411fcfac1f4a71015002a155 0644',
  'write-pr/SKILL.md 3a7d641fb3adade8d487fed37cfaa10263ee6547ec8498e3e2a17458f3c3f054 0644',
].map((snapshot) => {
  const [relativePath, hash, mode] = snapshot.split(' ');
  return {
    relativePath,
    hash,
    mode: Number.parseInt(mode, 8),
  };
});

const INTENTIONAL_UNIVERSAL_HASHES = new Map();
const CONCRETE_PROVIDER_ID =
  /\b(?:claude-(?:haiku|sonnet|opus)-[\w.-]+|openai\.gpt-[\w.-]+)\b/i;

const KIRO_PROMPT_SHA256 = {
  builder: 'a2ab3005bf9b72274690ae780e96a33a6588a90a528f36cdb19c41bed0bc3d66',
  'code-reviewer': 'afb7ab194e126627a48903edebea6109e150b4df2cbf64f5f6ddbb317c6dc83c',
  explore: 'fa5ce2ea004cc1258061970f98d3916690f4db4e527df032430c8e950594face',
  'photon-lead': 'd7baa6f52af96d8a95349aa0e929493817683a4336985524ef23abc5d79f072a',
  'research-validator': 'c0b17309751b84a549e5587cd5cfdbc2be897ac74d8259948ad12ecd36024dfe',
  researcher: '0adcd287058b3e998032463dd41c43aaadfd5eddef413030cd5f5ef636a1a263',
  tester: '2a872af0eb68fbb390bcfa90d5ef0597d1a2baa0645cece61beefb834ee35497',
  validator: '765025ba094fa45a51ab77d67cada9a2a7570372f70619697dadd2ba2efd85dc',
};

const KIRO_JSON_SHA256 = {
  builder: '5e37d98db3ccc2d14de457aeb5fd66d3aac0d132e6718b8ce00702a8022ef322',
  'code-reviewer': 'a4da35181264bcb54fec1452020f4eb533dde15669729fc038e918f4dd152166',
  explore: 'c9288066fc5443680a6b9faed447e21da78ece2e1c49b2f79f3f57b9739d24e5',
  'photon-lead': 'e4d6ed366b53e3a3a72ed517377541c6433c17288610d7a990ed0ff34099536c',
  'research-validator': '36bddb25df064a14c45daef63f658e1823c04aafb82537abfa90cb469c93d30c',
  researcher: 'd234a3721fe7a6b666baf92fdcfb3b5512f3225a1d4076f21c1338882fe3a2e9',
  tester: '0ea6a58a1f28d5aa0ddd8508a3bdba470c030c838a99495dd6e9297899293456',
  validator: 'de286ba2adcd80c2950fe298c0bd6d0a28133e3ee7717819ada5f02c866f8232',
};

const FIXTURE_FILES = {
  'platforms/model-policy.json': `${JSON.stringify(POLICY, null, 2)}\n`,
  'agents/builder/manifest.json': `${JSON.stringify({
    name: 'builder',
    description: DESCRIPTION,
    category: 'implementation',
    profile: 'sonnet',
    platforms: ['claude', 'codex', 'kiro'],
  }, null, 2)}\n`,
  'agents/builder/claude.md': `---
name: builder
description: ${DESCRIPTION}
model: sonnet
effort: medium
tools:
  - Read
  - Write
metadata:
  owner: catalog
---

Implement the scoped task.
`,
  'agents/builder/codex.toml': `name = "builder"
description = "${DESCRIPTION}"
model = "openai.gpt-5.6-luna"
model_reasoning_effort = "xhigh"
sandbox_mode = "workspace-write"
developer_instructions = """
Implement the scoped task.
"""
`,
  'skills/universal/write-pr/SKILL.md': `---
name: write-pr
description: >-
  Write a pull request description from the current changes.
compatibility:
  - claude
  - codex
metadata:
  source: catalog
---

Read [the local guide](references/guide.md), \`_shared/common.md\`, and
\`../_shared/common.md\`.
`,
  'skills/universal/write-pr/references/guide.md': '# Guide\n',
  'skills/claude/review-pr/SKILL.md': `---
name: review-pr
description: Review a pull request with Claude-native tools.
---

Review the pull request.
`,
  'skills/codex/review-pr/SKILL.md': `---
name: review-pr
description: Review a pull request with Codex-native tools.
---

Review the pull request.
`,
  'skills/_shared/common.md': '# Shared guidance\n',
};

async function writeFixtureFile(root, relativePath, contents) {
  const absolutePath = path.join(root, relativePath);
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, contents);
}

async function createFixture(
  t,
  overrides = {},
  prefix = path.join(tmpdir(), 'agents-catalog-'),
) {
  const root = await mkdtemp(prefix);
  t.after(() => rm(root, { recursive: true, force: true }));

  const files = { ...FIXTURE_FILES, ...overrides };
  for (const [relativePath, contents] of Object.entries(files)) {
    if (contents !== null) {
      await writeFixtureFile(root, relativePath, contents);
    }
  }
  return root;
}

async function createCompleteCliFixture(t) {
  const root = await createFixture(
    t,
    {
      'skills/claude/review-pr/SKILL.md': null,
      'skills/codex/review-pr/SKILL.md': null,
    },
    path.join(REPOSITORY_ROOT, 'test', '.catalog-cli-'),
  );

  for (let index = 1; index <= 7; index += 1) {
    const name = `agent-${String(index).padStart(2, '0')}`;
    const description = `Fixture agent ${index}.`;
    await writeFixtureFile(root, `agents/${name}/manifest.json`, `${JSON.stringify({
      name,
      description,
      category: 'testing',
      profile: 'haiku',
      platforms: ['claude', 'codex'],
    }, null, 2)}\n`);
    await writeFixtureFile(root, `agents/${name}/claude.md`, `---
name: ${name}
description: ${description}
model: haiku
effort: medium
---

Test the fixture.
`);
    await writeFixtureFile(root, `agents/${name}/codex.toml`, `name = "${name}"
description = "${description}"
model = "openai.gpt-5.6-luna"
model_reasoning_effort = "xhigh"
sandbox_mode = "read-only"
developer_instructions = "Test the fixture."
`);
  }

  for (let index = 1; index <= 49; index += 1) {
    const name = `universal-${String(index).padStart(2, '0')}`;
    await writeFixtureFile(root, `skills/universal/${name}/SKILL.md`, `---
name: ${name}
description: Universal fixture skill ${index}.
---
`);
  }

  for (let index = 1; index <= 0; index += 1) {
    const name = `platform-${String(index).padStart(2, '0')}`;
    for (const platform of ['claude', 'codex']) {
      await writeFixtureFile(root, `skills/${platform}/${name}/SKILL.md`, `---
name: ${name}
description: ${platform} fixture skill ${index}.
---
`);
    }
  }

  for (const script of ['catalog-lib.mjs', 'validate-catalog.mjs']) {
    await writeFixtureFile(
      root,
      `scripts/${script}`,
      await readFile(path.join(REPOSITORY_ROOT, 'scripts', script), 'utf8'),
    );
  }
  return root;
}

async function createTestSymlink(t, target, linkPath, type) {
  try {
    await symlink(target, linkPath, type);
    return true;
  } catch (error) {
    if (error.code === 'EPERM' || error.code === 'EACCES') {
      t.skip(`symlink creation unavailable: ${error.code}`);
      return false;
    }
    throw error;
  }
}

function messagesFor(catalog, policy = POLICY) {
  return validateCatalog(catalog, policy);
}

function canonicalizeJson(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJson);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalizeJson(value[key])]),
    );
  }
  return value;
}

test('production agent matrix has complete native families and retained Kiro behavior', async () => {
  const catalog = await loadCatalog(REPOSITORY_ROOT);
  const policy = await loadModelPolicy(REPOSITORY_ROOT);
  const expectedNames = AGENT_MATRIX.map(({ name }) => name);

  assert.equal(catalog.agents.length, 8);
  assert.deepEqual(
    catalog.agents.map(({ manifest }) => manifest.name),
    expectedNames,
  );

  for (const expected of AGENT_MATRIX) {
    const agent = catalog.agents.find(
      ({ manifest }) => manifest.name === expected.name,
    );
    assert.ok(agent, `${expected.name}: missing agent family`);

    assert.equal(agent.manifest.category, expected.category);
    assert.equal(agent.manifest.profile, expected.profile);
    assert.deepEqual(agent.manifest.platforms, ['claude', 'codex', 'kiro']);

    assert.equal(agent.claude.name, agent.manifest.name);
    assert.equal(agent.claude.description, agent.manifest.description);
    assert.equal(
      agent.claude.model,
      policy.profiles[expected.profile].claude.model,
    );
    assert.equal(
      agent.claude.effort,
      policy.profiles[expected.profile].claude.effort,
    );
    assert.ok(
      agent.claude.instructions.trim().length > 0,
      `${expected.name}: Claude instructions must not be empty`,
    );
    assert.doesNotMatch(
      agent.claude.instructions,
      /~\/\.kiro|_shared\/security-constraints/,
      `${expected.name}: Claude instructions contain unresolved Kiro paths`,
    );

    assert.equal(agent.codex.name, agent.manifest.name);
    assert.equal(agent.codex.description, agent.manifest.description);
    assert.equal(
      agent.codex.model,
      policy.profiles[expected.profile].codex.model,
    );
    assert.equal(
      agent.codex.model_reasoning_effort,
      policy.profiles[expected.profile].codex.effort,
    );
    assert.equal(agent.codex.sandbox_mode, expected.sandbox);
    assert.ok(
      agent.codex.developer_instructions.trim().length > 0,
      `${expected.name}: Codex instructions must not be empty`,
    );
    assert.doesNotMatch(
      agent.codex.developer_instructions,
      /~\/\.kiro|_shared\/security-constraints|mcp__|firecrawl_(?:search|scrape|map|extract)|\|\s*Agent\s*\|\s*Role\s*\|\s*Tools|\b(?:Haiku|Sonnet|Opus)\b|claude-(?:haiku|sonnet|opus)-[\w.-]+/i,
      `${expected.name}: Codex instructions contain provider-specific vocabulary`,
    );

    const familyDirectory = path.join(
      REPOSITORY_ROOT,
      'agents',
      expected.name,
    );
    const kiro = JSON.parse(await readFile(
      path.join(familyDirectory, 'kiro.json'),
      'utf8',
    ));
    const kiroPrompt = await readFile(path.join(
      familyDirectory,
      'kiro-prompt.md',
    ));
    assert.equal(kiro.name, expected.name);
    assert.ok(
      kiroPrompt.toString('utf8').trim().length > 0,
      `${expected.name}: retained Kiro prompt must not be empty`,
    );
    assert.equal(
      sha256(kiroPrompt),
      KIRO_PROMPT_SHA256[expected.name],
      `${expected.name}: retained Kiro prompt bytes changed`,
    );
    assert.equal(kiro.prompt, 'file://./kiro-prompt.md');
    kiro.prompt = `file://./${expected.name}-prompt.md`;
    assert.equal(
      sha256(JSON.stringify(canonicalizeJson(kiro))),
      KIRO_JSON_SHA256[expected.name],
      `${expected.name}: retained Kiro JSON behavior changed`,
    );
  }

  const flatAgentFiles = (await readdir(path.join(REPOSITORY_ROOT, 'agents'), {
    withFileTypes: true,
  }))
    .filter((entry) => entry.isFile())
    .map(({ name }) => name)
    .filter((name) => name.endsWith('.json') || name.endsWith('-prompt.md'));
  assert.deepEqual(flatAgentFiles, []);
});


test('does not distribute skills sourced from obra/superpowers', async () => {
  for (const relativeRoot of ['skills/universal', 'skills/claude', 'skills/codex']) {
    const entries = await readdir(path.join(REPOSITORY_ROOT, relativeRoot), {
      withFileTypes: true,
    }).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const importedSkills = entries
      .filter((entry) => entry.isDirectory() && SUPERPOWERS_SKILL_NAMES.has(entry.name))
      .map((entry) => entry.name)
      .sort();

    assert.deepEqual(importedSkills, [], `${relativeRoot} still contains Superpowers skills`);
  }
});

test('production universal skills preserve the complete source snapshot for both platforms', async () => {
  const catalog = await loadCatalog(REPOSITORY_ROOT);
  const policy = await loadModelPolicy(REPOSITORY_ROOT);
  const universal = catalog.skillVariants.universal;

  assert.deepEqual(
    universal.map(({ name }) => name),
    UNIVERSAL_SKILL_NAMES,
  );
  assert.equal(
    universal.reduce((count, variant) => count + variant.files.length, 0),
    73,
  );

  const expectedFiles = UNIVERSAL_SOURCE_SNAPSHOT.map((source) => ({
    ...source,
    relativePath: source.relativePath,
    hash: INTENTIONAL_UNIVERSAL_HASHES.get(source.relativePath) ?? source.hash,
  })).sort((left, right) => left.relativePath.localeCompare(right.relativePath));
  const actualFiles = [];
  for (const variant of universal) {
    for (const file of variant.files) {
      const relativePath = `${variant.name}/${file.name}`;
      assert.doesNotMatch(
        file.contents.toString('utf8'),
        CONCRETE_PROVIDER_ID,
        `${relativePath}: contains a concrete provider model ID`,
      );
      actualFiles.push({
        relativePath,
        hash: sha256(file.contents),
        mode: (await stat(file.path)).mode & 0o777,
      });
    }
  }
  actualFiles.sort((left, right) => left.relativePath.localeCompare(right.relativePath));
  assert.deepEqual(actualFiles, expectedFiles);

  const universalErrors = validateCatalog(catalog, policy).filter(
    (error) => error.includes('universal skill')
      || error.startsWith('skills/universal/'),
  );
  assert.deepEqual(universalErrors, []);

  const installFiles = (platform) => buildInstallSet(catalog, platform).skills
    .filter(({ name }) => UNIVERSAL_SKILL_NAMES.includes(name))
    .flatMap((skill) => skill.files.map((file) => ({
      skill: skill.name,
      name: file.name,
      source: path.relative(REPOSITORY_ROOT, file.path).split(path.sep).join('/'),
      hash: sha256(file.contents),
      mode: file.mode,
    })))
    .sort((left, right) => left.source.localeCompare(right.source));
  const claudeFiles = installFiles('claude');
  const codexFiles = installFiles('codex');
  const expectedInstallFiles = expectedFiles
    .map((file) => {
      const [skill, ...nameParts] = file.relativePath.split('/');
      return {
        skill,
        name: nameParts.join('/'),
        source: `skills/universal/${file.relativePath}`,
        hash: file.hash,
        mode: file.mode,
      };
    })
    .sort((left, right) => left.source.localeCompare(right.source));
  assert.equal(claudeFiles.length, 73);
  assert.deepEqual(claudeFiles, expectedInstallFiles);
  assert.deepEqual(claudeFiles, codexFiles);

  for (const name of UNIVERSAL_SKILL_NAMES) {
    const { stdout: legacyFiles } = await execFileAsync(
      'git',
      ['ls-files', '--', `skills/${name}`],
      { cwd: REPOSITORY_ROOT },
    );
    const present = [];
    for (const file of legacyFiles.split('\n').filter(Boolean)) {
      if (await stat(path.join(REPOSITORY_ROOT, file)).catch(() => null)) present.push(file);
    }
    assert.deepEqual(present, [], `${name}: legacy source directory is still tracked`);
  }
});

test('loads the exact model policy and a complete catalog fixture', async (t) => {
  const root = await createFixture(t);

  const policy = await loadModelPolicy(REPOSITORY_ROOT);
  const catalog = await loadCatalog(root);

  assert.deepEqual(policy, POLICY);
  assert.equal(catalog.agents.length, 1);
  assert.equal(catalog.skills.length, 2);
  assert.deepEqual(
    catalog.skillVariants,
    {
      universal: [catalog.skills[1].variants.universal],
      claude: [catalog.skills[0].variants.claude],
      codex: [catalog.skills[0].variants.codex],
    },
  );
  assert.deepEqual(validateCatalog(catalog, policy), []);
});

test('parses native agent formats and builds platform install sets', async (t) => {
  const root = await createFixture(t);
  const claudePath = path.join(root, 'agents/builder/claude.md');
  const codexPath = path.join(root, 'agents/builder/codex.toml');
  const claude = parseClaudeAgent(await readFile(claudePath, 'utf8'), claudePath);
  const codex = parseCodexAgent(await readFile(codexPath, 'utf8'), codexPath);
  const catalog = await loadCatalog(root);

  assert.equal(claude.model, POLICY.profiles.sonnet.claude.model);
  assert.deepEqual(claude.tools, ['Read', 'Write']);
  assert.match(claude.instructions, /Implement the scoped task/);
  assert.equal(codex.model_reasoning_effort, 'xhigh');
  assert.match(codex.developer_instructions, /Implement the scoped task/);
  assert.equal(sha256('catalog'), '652f55016243bf1b9f1bbea46d5749ef892dbe394e46de9d66ab1aacf0b4af57');

  const claudeSet = buildInstallSet(catalog, 'claude');
  const codexSet = buildInstallSet(catalog, 'codex');
  assert.equal(claudeSet.agents[0].path, claudePath);
  assert.equal(codexSet.agents[0].path, codexPath);
  assert.deepEqual(claudeSet.skills.map(({ name }) => name), ['review-pr', 'write-pr']);
  assert.deepEqual(codexSet.skills.map(({ name }) => name), ['review-pr', 'write-pr']);
  assert.equal(
    claudeSet.skills.find(({ name }) => name === 'write-pr').path,
    codexSet.skills.find(({ name }) => name === 'write-pr').path,
  );
  assert.equal(claudeSet.sharedFiles.length, 1);
  assert.throws(() => buildInstallSet(catalog, 'kiro'), /unsupported platform "kiro"/);
});

test('rejects Claude effort below the configured minimum', async (t) => {
  const root = await createFixture(t, {
    'agents/builder/claude.md': FIXTURE_FILES['agents/builder/claude.md'].replace(
      'effort: medium',
      'effort: low',
    ),
  });

  const errors = messagesFor(await loadCatalog(root));
  assert.ok(errors.includes('builder: Claude effort "low" is below required "medium"'));
});

test('rejects universal skill names duplicated in either platform install set', async (t) => {
  const root = await createFixture(t, {
    'skills/universal/review-pr/SKILL.md': `---
name: review-pr
description: A duplicate universal review skill.
---
`,
  });

  const errors = messagesFor(await loadCatalog(root));
  assert.ok(errors.includes('skill "review-pr" exists in universal and claude'));
  assert.ok(errors.includes('skill "review-pr" exists in universal and codex'));
});

test('reports malformed YAML frontmatter with its source path', async (t) => {
  const root = await createFixture(t, {
    'agents/builder/claude.md': `---
name: [builder
---
Broken YAML.
`,
  });

  await assert.rejects(
    () => loadCatalog(root),
    /agents[/\\]builder[/\\]claude\.md: invalid YAML frontmatter/,
  );
});

test('reports malformed TOML with its source path', async (t) => {
  const root = await createFixture(t, {
    'agents/builder/codex.toml': 'name = "builder"\nmodel = [\n',
  });

  await assert.rejects(
    () => loadCatalog(root),
    /agents[/\\]builder[/\\]codex\.toml: invalid TOML/,
  );
});

test('rejects native metadata and models that differ from the manifest policy', async (t) => {
  const root = await createFixture(t, {
    'agents/builder/claude.md': FIXTURE_FILES['agents/builder/claude.md'].replace(
      `description: ${DESCRIPTION}`,
      'description: Different description.',
    ),
    'agents/builder/codex.toml': FIXTURE_FILES['agents/builder/codex.toml'].replace(
      'openai.gpt-5.6-luna',
      'openai.gpt-5.6-sol',
    ),
  });

  const errors = messagesFor(await loadCatalog(root));
  assert.ok(errors.includes('builder: Claude description does not match manifest'));
  assert.ok(errors.includes(
    'builder: Codex model "openai.gpt-5.6-sol" does not match profile "sonnet" model "openai.gpt-5.6-luna"',
  ));
});

test('reports missing provider sections in a recognized model profile', async (t) => {
  const root = await createFixture(t);
  const policy = structuredClone(POLICY);
  delete policy.profiles.sonnet.claude;
  delete policy.profiles.sonnet.codex;

  const errors = messagesFor(await loadCatalog(root), policy);
  assert.ok(errors.includes('model profile "sonnet": missing Claude policy'));
  assert.ok(errors.includes('model profile "sonnet": missing Codex policy'));
});

test('reports missing required fields in recognized model provider policies', async (t) => {
  const root = await createFixture(t);
  const policy = structuredClone(POLICY);
  policy.profiles.sonnet.claude = {};
  policy.profiles.sonnet.codex = {};

  const errors = messagesFor(await loadCatalog(root), policy);
  assert.ok(errors.includes(
    'model profile "sonnet": Claude policy requires a non-empty model',
  ));
  assert.ok(errors.includes(
    'model profile "sonnet": Claude policy requires a non-empty effort',
  ));
  assert.ok(errors.includes(
    'model profile "sonnet": Codex policy requires a non-empty model',
  ));
  assert.ok(errors.includes(
    'model profile "sonnet": Codex policy requires a non-empty effort',
  ));
});

test('rejects concrete provider model IDs in universal skills', async (t) => {
  const root = await createFixture(t, {
    'skills/universal/write-pr/SKILL.md':
      `${FIXTURE_FILES['skills/universal/write-pr/SKILL.md']}\nUse global.anthropic.claude-opus-4-8 here.\n`,
  });

  const errors = messagesFor(await loadCatalog(root));
  assert.ok(errors.includes('universal skill "write-pr" contains concrete provider model ID "global.anthropic.claude-opus-4-8"'));
});

test('rejects invalid skill names and frontmatter name mismatches', async (t) => {
  const root = await createFixture(t, {
    'skills/claude/Bad_Name/SKILL.md': `---
name: another-name
description: Invalid skill metadata.
---
`,
  });

  const errors = messagesFor(await loadCatalog(root));
  assert.ok(errors.includes('skills/claude/Bad_Name/SKILL.md: skill name "Bad_Name" is invalid'));
  assert.ok(errors.includes(
    'skills/claude/Bad_Name/SKILL.md: frontmatter name "another-name" does not match directory "Bad_Name"',
  ));
});

test('rejects absolute and escaping skill references', async (t) => {
  const root = await createFixture(t, {
    'skills/codex/review-pr/SKILL.md': `---
name: review-pr
description: Review a pull request with unsafe references.
---

Read [an absolute file](/etc/passwd) and [an escaping file](../../secrets.md).
`,
  });

  const errors = messagesFor(await loadCatalog(root));
  assert.ok(errors.includes(
    'skills/codex/review-pr/SKILL.md: unsafe absolute reference "/etc/passwd"',
  ));
  assert.ok(errors.includes(
    'skills/codex/review-pr/SKILL.md: reference "../../secrets.md" escapes the skill or shared directory',
  ));
});

test('rejects Windows drive-letter and UNC absolute skill references', async (t) => {
  const root = await createFixture(t, {
    'skills/codex/review-pr/SKILL.md': `---
name: review-pr
description: Review a pull request with unsafe Windows references.
---

Read [a drive path](C:\\temp\\guide.md) and
[a UNC path](\\\\server\\share\\guide.md).
`,
  });

  const errors = messagesFor(await loadCatalog(root));
  assert.ok(errors.includes(
    'skills/codex/review-pr/SKILL.md: unsafe absolute reference "C:\\temp\\guide.md"',
  ));
  assert.ok(errors.includes(
    'skills/codex/review-pr/SKILL.md: unsafe absolute reference "\\\\server\\share\\guide.md"',
  ));
});

test('rejects Windows-style escaping skill references', async (t) => {
  const root = await createFixture(t, {
    'skills/codex/review-pr/SKILL.md': `---
name: review-pr
description: Review a pull request with an escaping Windows reference.
---

Read [an escaping file](..\\..\\secrets.md).
`,
  });

  const errors = messagesFor(await loadCatalog(root));
  assert.ok(errors.includes(
    'skills/codex/review-pr/SKILL.md: reference "..\\..\\secrets.md" escapes the skill or shared directory',
  ));
});

test('rejects case-insensitive file URIs and Windows drive-relative references', async (t) => {
  const root = await createFixture(t, {
    'skills/codex/review-pr/SKILL.md': `---
name: review-pr
description: Review a pull request with unsafe URI-like references.
---

Read [a file URI](FILE:/etc/passwd) and
[a drive-relative path](C:..\\..\\secret.md).
`,
  });

  const errors = messagesFor(await loadCatalog(root));
  assert.ok(errors.includes(
    'skills/codex/review-pr/SKILL.md: unsafe absolute reference "FILE:/etc/passwd"',
  ));
  assert.ok(errors.includes(
    'skills/codex/review-pr/SKILL.md: unsafe absolute reference "C:..\\..\\secret.md"',
  ));
});

test('ignores inline code examples that are not supported relative file references', async (t) => {
  const root = await createFixture(t, {
    'skills/universal/write-pr/SKILL.md': `---
name: write-pr
description: A skill with command and API examples.
---

Use \`/\`, \`/api/v1/pulls\`, and \`/tmp/review-output.md\` as examples.
`,
  });

  assert.deepEqual(messagesFor(await loadCatalog(root)), []);
});

test('preserves an in-tree symlinked auxiliary skill file', async (t) => {
  const root = await createFixture(t);
  const linkPath = path.join(
    root,
    'skills/universal/write-pr/references/linked-guide.md',
  );
  if (!await createTestSymlink(t, 'guide.md', linkPath)) {
    return;
  }

  const catalog = await loadCatalog(root);
  const writePr = catalog.skillVariants.universal.find(
    ({ name }) => name === 'write-pr',
  );
  const linkedGuide = writePr.files.find(
    ({ name }) => name === 'references/linked-guide.md',
  );

  assert.ok(linkedGuide);
  assert.equal(linkedGuide.contents.toString('utf8'), '# Guide\n');
});

test('rejects an out-of-tree symlinked auxiliary skill file', async (t) => {
  const root = await createFixture(t);
  const externalRoot = await mkdtemp(path.join(tmpdir(), 'agents-catalog-external-'));
  t.after(() => rm(externalRoot, { recursive: true, force: true }));
  const externalPath = path.join(externalRoot, 'secret.md');
  await writeFile(externalPath, '# External secret\n');
  const linkPath = path.join(
    root,
    'skills/universal/write-pr/references/escape.md',
  );
  if (!await createTestSymlink(t, externalPath, linkPath)) {
    return;
  }

  await assert.rejects(
    () => loadCatalog(root),
    /skills[/\\]universal[/\\]write-pr[/\\]references[/\\]escape\.md: resolved path escapes owning directory/,
  );
});

test('rejects an out-of-tree symlinked required catalog input', async (t) => {
  const root = await createFixture(t, {
    'skills/codex/review-pr/SKILL.md': null,
  });
  const externalRoot = await mkdtemp(path.join(tmpdir(), 'agents-catalog-external-'));
  t.after(() => rm(externalRoot, { recursive: true, force: true }));
  const externalPath = path.join(externalRoot, 'SKILL.md');
  await writeFile(externalPath, `---
name: review-pr
description: External required input.
---
`);
  const skillDirectory = path.join(root, 'skills/codex/review-pr');
  await mkdir(skillDirectory, { recursive: true });
  const linkPath = path.join(skillDirectory, 'SKILL.md');
  if (!await createTestSymlink(t, externalPath, linkPath)) {
    return;
  }

  await assert.rejects(
    () => loadCatalog(root),
    /skills[/\\]codex[/\\]review-pr[/\\]SKILL\.md: resolved path escapes owning directory/,
  );
});

test('rejects an out-of-tree symlinked model policy directory', async (t) => {
  const root = await createFixture(t);
  const externalRoot = await mkdtemp(path.join(tmpdir(), 'agents-catalog-external-'));
  t.after(() => rm(externalRoot, { recursive: true, force: true }));
  await writeFile(
    path.join(externalRoot, 'model-policy.json'),
    `${JSON.stringify(POLICY)}\n`,
  );
  const platformsPath = path.join(root, 'platforms');
  await rm(platformsPath, { recursive: true });
  if (!await createTestSymlink(t, externalRoot, platformsPath, 'dir')) {
    return;
  }

  await assert.rejects(
    () => loadModelPolicy(root),
    /platforms: resolved path escapes owning directory/,
  );
});

test('reports missing required native agent variants', async (t) => {
  const root = await createFixture(t, {
    'agents/builder/codex.toml': null,
  });

  const errors = messagesFor(await loadCatalog(root));
  assert.ok(errors.includes('builder: missing Codex agent variant'));
});

test('validation CLI prints the exact success output', async (t) => {
  const root = await createCompleteCliFixture(t);

  const { stdout, stderr } = await execFileAsync(
    process.execPath,
    ['scripts/validate-catalog.mjs'],
    { cwd: root },
  );

  assert.equal(stderr, '');
  assert.equal(
    stdout,
    'Catalog valid: 8 agents, 50 skills (50 universal, 0 Claude, 0 Codex)\n',
  );
});

test('README and focused documentation links resolve locally', async () => {
  const files = [
    'README.md',
    'docs/getting-started.md',
    'docs/compatibility.md',
    'docs/platforms/claude.md',
    'docs/platforms/codex.md',
    'docs/authoring.md',
    'docs/testing.md',
  ];
  const localLink = /\[[^\]]+]\(([^)]+)\)/g;

  const readme = await readFile(path.join(REPOSITORY_ROOT, 'README.md'), 'utf8');
  assert.ok(readme.split(/\r?\n/).length - 1 < 180);
  assert.match(readme, /node scripts\/install\.mjs claude/);
  assert.match(readme, /node scripts\/install\.mjs codex/);

  for (const relativeFile of files) {
    const sourcePath = path.join(REPOSITORY_ROOT, relativeFile);
    const contents = await readFile(sourcePath, 'utf8');
    for (const match of contents.matchAll(localLink)) {
      const target = match[1].trim().split('#', 1)[0];
      if (!target || /^[a-z][a-z\d+.-]*:/i.test(target) || target.startsWith('#')) {
        continue;
      }
      await assert.doesNotReject(
        () => stat(path.resolve(path.dirname(sourcePath), target)),
        `${relativeFile} links to missing target ${target}`,
      );
    }
  }
});
