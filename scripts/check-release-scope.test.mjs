import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = resolve(fileURLToPath(new URL('./check-release-scope.mjs', import.meta.url)));
async function fixture(setup, allowed = ['release.txt']) {
  const root = await mkdtemp(join(tmpdir(), 'courtmatch-release-'));
  try {
    const git = (args) => {
      const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
    };
    git(['init', '-b', 'main']);
    git(['config', 'user.name', 'Release Test']);
    git(['config', 'user.email', 'release@example.invalid']);
    await writeFile(join(root, 'base.txt'), 'base\\n');
    git(['add', 'base.txt']);
    git(['commit', '-m', 'base']);
    await setup(root, git);
    return spawnSync(process.execPath, [script, '--allow', ...allowed], { cwd: root, encoding: 'utf8' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
test('accepts only explicitly allowed staged paths', async () => {
  const result = await fixture(async (root, git) => {
    await writeFile(join(root, 'release.txt'), 'safe\\n');
    git(['add', 'release.txt']);
  });
  assert.equal(result.status, 0, result.stderr);
});
test('rejects staged paths outside the allowlist', async () => {
  const result = await fixture(async (root, git) => {
    await writeFile(join(root, 'other.txt'), 'blocked\\n');
    git(['add', 'other.txt']);
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /outside the explicit release scope/);
});
test('requires the allowlist to match the staged set exactly', async () => {
  const result = await fixture(async (root, git) => {
    await writeFile(join(root, 'release.txt'), 'safe\\n');
    git(['add', 'release.txt']);
  }, ['release.txt', 'never-staged.txt']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /allowlisted paths must match the staged set exactly/);
});
test('rejects unsafe wildcard or parent allow paths', async () => {
  for (const allowPath of ['*', '../release.txt', '-release.txt']) {
    const root = await mkdtemp(join(tmpdir(), 'courtmatch-release-'));
    try {
      const git = (args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
      git(['init', '-b', 'main']);
      const result = spawnSync(process.execPath, [script, '--allow', allowPath], { cwd: root, encoding: 'utf8' });
      assert.notEqual(result.status, 0, allowPath);
      assert.match(result.stderr, /exact, safe paths/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
});
test('rejects staged deletions', async () => {
  const root = await mkdtemp(join(tmpdir(), 'courtmatch-release-'));
  try {
    const git = (args) => {
      const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
    };
    git(['init', '-b', 'main']);
    git(['config', 'user.name', 'Release Test']);
    git(['config', 'user.email', 'release@example.invalid']);
    await writeFile(join(root, 'release.txt'), 'initial\\n');
    git(['add', 'release.txt']);
    git(['commit', '-m', 'base']);
    const fs = await import('node:fs/promises');
    await fs.unlink(join(root, 'release.txt'));
    git(['add', '-u']);
    const result = spawnSync(process.execPath, [script, '--allow', 'release.txt'], { cwd: root, encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /deletions\/renames/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test('rejects whitespace errors in every staged file', async () => {
  const result = await fixture(async (root, git) => {
    await writeFile(join(root, 'release.txt'), 'trailing whitespace  \n');
    git(['add', 'release.txt']);
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /whitespace errors/);
});
