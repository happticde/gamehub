import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateNotices} from '../../../licensing/generate.mjs';

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Only these public templates may be published. Never take a file path from a page.
const setupFiles = new Map([
  ['docker-compose.images.yml', 'compose.yaml'],
  ['compose.mcp.yaml', 'compose.mcp.yaml'],
  ['deploy/Caddyfile.mcp', 'Caddyfile.mcp'],
]);
const stableTag = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function git(root, ...args) {
  return execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trimEnd();
}

export function validateManifest(manifest) {
  if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.sections) || !manifest.sections.length) {
    throw new Error('Unsupported or empty documentation manifest');
  }
  const seen = new Set();
  for (const section of manifest.sections) {
    if (typeof section.label !== 'string' || !section.label || !Array.isArray(section.items) || !section.items.length) {
      throw new Error('Every documentation section needs a label and pages');
    }
    for (const name of section.items) {
      // Explicit public Markdown allowlist; never enumerate or open arbitrary checkout files.
      if (typeof name !== 'string' || !/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.md$/.test(name)
          || name.startsWith('agents/') || name.startsWith('site/') || name.startsWith('source-review-') || seen.has(name)) {
        throw new Error(`Invalid, private, or duplicate documentation path: ${name}`);
      }
      seen.add(name);
    }
  }
  if (!seen.has('index.md')) throw new Error('The documentation needs index.md');
  return seen;
}

export function publishedTags(releases) {
  if (!Array.isArray(releases)) throw new Error('Expected a GitHub release list');
  const tags = releases.filter(release => release.draft === false && release.prerelease === false
    && typeof release.published_at === 'string' && stableTag.test(release.tag_name)).map(release => release.tag_name);
  if (new Set(tags).size !== tags.length) throw new Error('Duplicate published release');
  return tags.sort((a, b) => {
    const left = a.slice(1).split('.').map(BigInt);
    const right = b.slice(1).split('.').map(BigInt);
    for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return left[i] > right[i] ? -1 : 1;
    return 0;
  });
}

export function validatePublication(policy) {
  if (!policy || policy.schemaVersion !== 1 || !Array.isArray(policy.withdrawnVersions)
      || !policy.sourceOverrides || typeof policy.sourceOverrides !== 'object'
      || Array.isArray(policy.sourceOverrides)) throw new Error('Invalid documentation publication policy');
  const withdrawn = new Set();
  for (const version of policy.withdrawnVersions) {
    if (typeof version !== 'string' || !stableTag.test(`v${version}`) || withdrawn.has(version)) {
      throw new Error('Invalid or duplicate withdrawn documentation version');
    }
    withdrawn.add(version);
  }
  for (const [version, commit] of Object.entries(policy.sourceOverrides)) {
    if (!stableTag.test(`v${version}`) || typeof commit !== 'string' || !/^[a-f0-9]{40}$/.test(commit)
        || withdrawn.has(version)) throw new Error('Invalid pinned documentation correction');
  }
  return policy;
}

function readSource(root, ref, name) {
  if (ref) {
    const entry = git(root, 'ls-tree', ref, '--', name);
    if (!entry.startsWith('100644 blob ') && !entry.startsWith('100755 blob ')) {
      throw new Error(`Missing or non-regular documentation input: ${ref}:${name}`);
    }
    // Preserve the original whitespace and final newline of downloadable templates.
    return execFileSync('git', ['show', `${ref}:${name}`], {cwd: root, encoding: 'utf8'});
  }
  const fullPath = path.join(root, name);
  // Check every parent as well: a symlinked guides directory must not escape the allowlist.
  let current = root;
  for (const part of name.split('/')) {
    current = path.join(current, part);
    if (lstatSync(current).isSymbolicLink()) throw new Error(`Symlink documentation input: ${name}`);
  }
  return readFileSync(fullPath, 'utf8');
}

export function rewriteSourceLinks(markdown, name, included, repository, ref, downloads = new Map()) {
  // Keep code examples byte-for-byte. Only Markdown destinations outside fences are rewritten.
  let fence = null;
  return markdown.split('\n').map(line => {
    const marker = line.match(/^\s*(`{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = marker[1][0];
      else if (marker[1][0] === fence) fence = null;
      return line;
    }
    if (fence) return line;
    return line.replace(/\]\(([^\s)]+)\)/g, (match, target) => {
      if (/^(?:[a-z][a-z\d+.-]*:|#|\/)/i.test(target)) {
        if (target.startsWith('file:')) throw new Error(`Local file URL in public documentation: ${name}`);
        return match;
      }
      const [destination, suffix = ''] = target.split(/(?=[#?])/s, 2);
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(name), destination));
      if (included.has(resolved)) return match;
      // A typo in a docs link must fail the Docusaurus build rather than become a silent GitHub 404.
      if (!resolved.startsWith('../')) return match;
      const repoPath = path.posix.normalize(path.posix.join('docs', resolved));
      if (repoPath.startsWith('../') || repoPath.split('/').some(part => part === '.env' || part.startsWith('.env.'))) {
        throw new Error(`Disallowed source link in ${name}`);
      }
      if (downloads.has(repoPath)) return `](pathname:///${downloads.get(repoPath)}${suffix})`;
      return `](https://github.com/${repository}/blob/${encodeURIComponent(ref)}/${repoPath}${suffix})`;
    });
  }).join('\n');
}

function writeJson(destination, value) {
  mkdirSync(path.dirname(destination), {recursive: true});
  writeFileSync(destination, JSON.stringify(value, null, 2) + '\n');
}

export function prepare({root, output, releases = [], repository = 'happticde/gamehub', candidate = '', currentRef = null}) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) throw new Error('Invalid GitHub repository');
  if (candidate && !stableTag.test(`v${candidate}`)) throw new Error('Invalid candidate version');
  if (currentRef && !/^[a-f0-9]{40}$/.test(currentRef)) throw new Error('Preview source must be an immutable commit');
  const currentManifest = JSON.parse(readSource(root, currentRef, 'docs/site/content.json'));
  validateManifest(currentManifest);
  const publicationPath = 'docs/site/publication.json';
  const publication = validatePublication(existsSync(path.join(root, publicationPath))
    ? JSON.parse(readSource(root, null, publicationPath))
    : {schemaVersion: 1, withdrawnVersions: [], sourceOverrides: {}});
  const tags = publishedTags(releases);
  const snapshots = [];
  const skipped = [];
  for (const tag of tags) {
    if (publication.withdrawnVersions.includes(tag.slice(1))) {
      skipped.push(tag);
      continue;
    }
    // Resolve to the immutable commit once, including annotated tags. Never render old docs from main.
    // A reviewed correction may pin a later source commit without moving a product release tag.
    const source = publication.sourceOverrides[tag.slice(1)] || tag;
    const sha = git(root, 'rev-parse', '--verify', `${source}^{commit}`);
    if (source !== tag) git(root, 'merge-base', '--is-ancestor', sha, 'HEAD');
    if (!git(root, 'ls-tree', sha, '--', 'docs/site/content.json')) {
      if (source !== tag) throw new Error('Pinned documentation correction has no content manifest');
      skipped.push(tag);
      continue;
    }
    const manifest = JSON.parse(readSource(root, sha, 'docs/site/content.json'));
    validateManifest(manifest);
    // A handbook correction may update instructions but cannot replace released templates.
    const productRef = source === tag ? sha : git(root, 'rev-parse', '--verify', `${tag}^{commit}`);
    snapshots.push({version: tag.slice(1), ref: sha, productRef, manifest});
  }
  if (candidate) {
    if (publication.withdrawnVersions.includes(candidate)) throw new Error('Candidate version is withdrawn');
    if (snapshots.some(snapshot => snapshot.version === candidate)) throw new Error('Candidate version already published');
    snapshots.unshift({version: candidate, ref: null, manifest: currentManifest});
  }
  for (const name of ['.generated', 'versioned_docs', 'versioned_sidebars']) {
    rmSync(path.join(output, name), {recursive: true, force: true});
  }
  const assets = path.join(output, '.generated/static');
  mkdirSync(assets, {recursive: true});
  const digest = createHash('sha256');
  const metadata = [];
  const currentSha = git(root, 'rev-parse', 'HEAD');
  function render({version, ref, productRef = ref, manifest}) {
    const included = validateManifest(manifest);
    const destination = path.join(output, version === 'current' ? '.generated/current' : `versioned_docs/version-${version}`);
    const sourceRef = ref || (version === 'current' ? 'main' : currentSha);
    digest.update(JSON.stringify([version, manifest]));
    const downloads = new Map();
    if (manifest.setupDownloads === true) {
      const directory = `downloads/${version === 'current' ? 'next' : version}`;
      mkdirSync(path.join(assets, directory), {recursive: true});
      for (const [source, filename] of setupFiles) {
        const content = readSource(root, productRef, source);
        const target = `${directory}/${filename}`;
        writeFileSync(path.join(assets, target), content);
        digest.update(JSON.stringify([target, content]));
        downloads.set(source, target);
      }
    }
    const sidebar = manifest.sections.map(section => ({
      type: 'category', label: section.label, collapsed: section.label !== 'Start here',
      items: section.items.map(name => name.slice(0, -3)),
    }));
    for (const name of included) {
      const raw = readSource(root, ref, `docs/${name}`);
      const markdown = rewriteSourceLinks(raw, name, included, repository, sourceRef, downloads);
      const frontmatter = [
        '---', `id: ${path.posix.basename(name, '.md')}`,
        ...(name === 'index.md' ? ['slug: /', 'title: GameHub handbook'] : []),
        `custom_edit_url: https://github.com/${repository}/blob/${sourceRef}/docs/${name}`, '---', '',
      ].join('\n');
      const target = path.join(destination, name);
      mkdirSync(path.dirname(target), {recursive: true});
      writeFileSync(target, frontmatter + markdown);
      digest.update(JSON.stringify([version, name, markdown]));
    }
    if (version === 'current') writeJson(path.join(output, '.generated/sidebar.json'), {handbook: sidebar});
    else writeJson(path.join(output, `versioned_sidebars/version-${version}-sidebars.json`), {handbook: sidebar});
    metadata.push({version, commit: ref || currentSha, pages: included.size, downloads: [...downloads.values()]});
  }
  render({version: 'current', ref: currentRef, manifest: currentManifest});
  snapshots.forEach(render);
  writeJson(path.join(output, 'versions.json'), snapshots.map(snapshot => snapshot.version));
  const result = {schemaVersion: 1, repository, snapshots: metadata, skipped, contentHash: digest.digest('hex')};
  writeJson(path.join(output, '.generated/metadata.json'), result);
  console.log(`Prepared ${metadata.length} documentation stand(s); ${skipped.length} release(s) withdrawn or predating the handbook.`);
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const releases = process.env.DOCS_RELEASES_FILE ? JSON.parse(readFileSync(process.env.DOCS_RELEASES_FILE, 'utf8')) : [];
  prepare({root: path.resolve(site, '../..'), output: site, releases,
    repository: process.env.GITHUB_REPOSITORY || 'happticde/gamehub',
    candidate: process.env.DOCS_CANDIDATE_VERSION || '', currentRef: process.env.DOCS_SOURCE_REF || null});
  const legal = path.join(site, 'static/legal');
  mkdirSync(legal, {recursive: true});
  const generated = path.join(site, '.generated/legal');
  generateNotices({input: site, output: generated});
  copyFileSync(path.join(generated, 'THIRD_PARTY_NOTICES.txt'), path.join(legal, 'THIRD_PARTY_NOTICES.txt'));
  copyFileSync(path.resolve(site, '../../LICENSE'), path.join(legal, 'AGPL-3.0-only.txt'));
  copyFileSync(path.join(site, 'LICENSE'), path.join(legal, 'MIT.txt'));

}
