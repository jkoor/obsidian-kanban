const assert = require('node:assert/strict');
const { test } = require('node:test');
const packageMetadata = require('../package.json');
const manifest = require('../manifest.json');
const versions = require('../versions.json');
const docsManifest = require('../docs/.obsidian/plugins/obsidian-kanban/manifest.json');

test('keeps the package release and Obsidian compatibility metadata in sync', () => {
  assert.equal(manifest.version, packageMetadata.version);
  assert.equal(versions[manifest.version], manifest.minAppVersion);
});

test('uses the same author and GitHub repository in the package and plugin manifests', () => {
  assert.ok(packageMetadata.author);
  assert.equal(manifest.author, packageMetadata.author);
  assert.equal(docsManifest.author, packageMetadata.author);
  assert.equal(manifest.authorUrl, packageMetadata.homepage);
  assert.equal(docsManifest.authorUrl, packageMetadata.homepage);
  assert.equal(packageMetadata.repository.url, `git+${packageMetadata.homepage}.git`);
});
