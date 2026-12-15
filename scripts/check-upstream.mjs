import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The compare API lists at most 300 files, so a long upstream range hides
// changes. Git trees list every file, so they are the source of truth here.
const COMPARE_FILE_LIMIT = 300;

// Maps changed upstream files to the ported skills whose upstream directory they sit in.
export function changedSkills(source, files) {
  const changes = new Map();
  for (const file of files) {
    for (const [skill, upstreamPath] of Object.entries(source.skills)) {
      if (file.filename.startsWith(`${upstreamPath}/`)) {
        if (!changes.has(skill)) changes.set(skill, []);
        changes.get(skill).push(file);
      }
    }
  }
  return changes;
}

// Returns the added, removed, and modified files between two path-to-blob-SHA maps.
export function diffTrees(before, after) {
  const files = [];
  for (const [filename, sha] of after) {
    if (!before.has(filename)) files.push({ filename, status: 'added' });
    else if (before.get(filename) !== sha) files.push({ filename, status: 'modified' });
  }
  for (const filename of before.keys()) {
    if (!after.has(filename)) files.push({ filename, status: 'removed' });
  }
  return files.sort((left, right) => left.filename.localeCompare(right.filename));
}

// Returns the deepest directory that contains every ported skill path.
export function commonDirectory(paths) {
  const split = paths.map((entry) => entry.split('/'));
  const common = [];
  for (let index = 0; split.every((parts) => index < parts.length - 1); index += 1) {
    const part = split[0][index];
    if (!split.every((parts) => parts[index] === part)) break;
    common.push(part);
  }
  return common.join('/');
}

async function gh(endpoint) {
  const { stdout } = await execFileAsync('gh', ['api', endpoint], {
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

async function treeFiles(repo, ref, directory) {
  const tree = await gh(`repos/${repo}/git/trees/${ref}:${directory}?recursive=1`);
  if (tree.truncated) {
    throw new Error(`tree ${ref}:${directory} in ${repo} is truncated; narrow the directory`);
  }
  const files = new Map();
  for (const entry of tree.tree) {
    if (entry.type === 'blob') files.set(`${directory}/${entry.path}`, entry.sha);
  }
  return files;
}

async function comparePatches(source, head) {
  const result = await gh(`repos/${source.repo}/compare/${source.ref}...${head}`);
  const patches = new Map();
  for (const file of result.files ?? []) patches.set(file.filename, file.patch);
  return { patches, complete: (result.files ?? []).length < COMPARE_FILE_LIMIT };
}

async function main() {
  const showDiff = process.argv.includes('--diff');
  const lock = JSON.parse(await readFile(path.join(root, 'upstream.json'), 'utf8'));
  let outdated = false;

  for (const source of lock.sources) {
    const head = (await gh(`repos/${source.repo}/commits/${source.branch}`)).sha;
    const directory = commonDirectory(Object.values(source.skills));
    const [before, after] = await Promise.all([
      treeFiles(source.repo, source.ref, directory),
      treeFiles(source.repo, head, directory),
    ]);
    const changes = changedSkills(source, diffTrees(before, after));

    if (changes.size === 0) {
      console.log(`${source.name}: up to date at ${source.ref.slice(0, 7)}`);
      continue;
    }

    outdated = true;
    const compare = showDiff ? await comparePatches(source, head) : null;
    console.log(
      `${source.name}: ${changes.size} skill(s) changed upstream since ${source.ref.slice(0, 7)} (head ${head})`,
    );
    console.log(`  https://github.com/${source.repo}/compare/${source.ref}...${head}`);
    if (compare && !compare.complete) {
      console.log(
        `  The compare API stopped at ${COMPARE_FILE_LIMIT} files, so some patches are missing. Run git diff ${source.ref} ${head} in a clone for those.`,
      );
    }
    for (const [skill, files] of changes) {
      console.log(`  ${skill}`);
      for (const file of files) {
        console.log(`    ${file.status} ${file.filename}`);
        if (compare) console.log(compare.patches.get(file.filename) ?? '    (no patch from the compare API)');
      }
    }
  }

  if (outdated) {
    console.log(
      '\nMerge the upstream changes into skills/universal/<skill>/ by hand, keeping local adaptations, then set "ref" in upstream.json to the head SHA.',
    );
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`check-upstream failed: ${error.message}`);
    process.exitCode = 2;
  });
}
