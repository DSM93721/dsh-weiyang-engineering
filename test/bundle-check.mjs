// Bundle audit for the slimmed engineering plugin. Loader-level checks need
// DSH's Electron Node (ELECTRON_RUN_AS_NODE=1); elsewhere they report SKIP.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgDir = path.resolve(here, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
const results = [];
const check = (name, ok, detail = '') => results.push([name, ok === 'skip' ? 'SKIP' : ok ? 'PASS' : 'FAIL', String(detail).slice(0, 220)]);

const exeAnchor = path.join(path.dirname(process.execPath), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh');
const anchor = [process.env.DSH_INSTALL_DIR || '', exeAnchor].find((candidate) => {
  try { return candidate && fs.existsSync(path.join(candidate, 'package.json')); } catch { return false; }
}) || '';

check('manifest-name', manifest.name === '@dsm93721/dsh-weiyang-engineering', manifest.name);
check('manifest-version', manifest.version === '0.19.0', manifest.version);
check('manifest-bundle-patch', manifest.dsh?.bundle?.patch === './cordis.patch.yml', manifest.dsh?.bundle?.patch);
check('manifest-engines-dsh', typeof manifest.engines?.dsh === 'string' && manifest.engines.dsh.includes('0.4.0-rc.2'), manifest.engines?.dsh);
check('zero-custom-dependencies', !manifest.dependencies && !manifest.optionalDependencies && !manifest.peerDependencies, 'no dependencies/optionalDependencies/peerDependencies');
check('files-include-skill', manifest.files?.includes('skills') && fs.existsSync(path.join(pkgDir, 'skills', 'weiyang-playbook', 'SKILL.md')), 'skills/weiyang-playbook/SKILL.md');
check('files-include-check', ['check.js', 'calc.js', 'schema.js', 'validate.js'].every((name) => fs.existsSync(path.join(pkgDir, 'lib', name))) && fs.existsSync(path.join(pkgDir, 'lib', 'taihe', 'inference.js')) && fs.existsSync(path.join(pkgDir, 'lib', 'taihe', 'verify', 'index.mjs')) && fs.existsSync(path.join(pkgDir, 'lib', 'taihe', 'verify', 'NOTICE.md')), 'lib/check.js + calc/schema/validate + taihe/inference + taihe/verify');
check('files-include-net-probe', fs.existsSync(path.join(pkgDir, 'lib', 'net-probe.js')), 'lib/net-probe.js (auto env monitor)');
check('files-include-vision', fs.existsSync(path.join(pkgDir, 'lib', 'vision.js')), 'lib/vision.js');
check('files-include-env-context', fs.existsSync(path.join(pkgDir, 'lib', 'env-context.js')), 'lib/env-context.js');
check('files-include-immune', fs.existsSync(path.join(pkgDir, 'lib', 'immune.js')), 'lib/immune.js');
check('files-include-metabolism', fs.existsSync(path.join(pkgDir, 'lib', 'metabolism.js')), 'lib/metabolism.js');
check('files-include-metabolism-host', fs.existsSync(path.join(pkgDir, 'lib', 'metabolism-host.js')), 'lib/metabolism-host.js');
const retiredPaths = ['store.js', 'engine.js', 'verify', 'pnp', 'taihe/index.js', 'taihe/engine.js', 'taihe/gist.js', 'taihe/schemas.js', 'taihe/store.js'];
check('retired-lib-removed', retiredPaths.every((item) => !fs.existsSync(path.join(pkgDir, 'lib', item))), 'no ledger/verify/PNP/Taihe-domain/gist modules');
check('retired-cli-removed', !fs.existsSync(path.join(pkgDir, 'bin')) && manifest.bin === undefined, 'no bin/weiyang-verify');
check('locale-exports', manifest.exports?.['./locale/*.json'] === './locale/*.json' && manifest.exports?.['./icon'] === './icon.svg', 'exports present');
check('check-exports', manifest.exports?.['./check'] === './lib/check.js' && manifest.exports?.['./calc'] === './lib/calc.js', 'exports check/calc');
check('net-probe-exports', manifest.exports?.['./net-probe'] === './lib/net-probe.js', 'exports net-probe');
check('vision-exports', manifest.exports?.['./vision'] === './lib/vision.js', 'exports vision');
check('env-context-exports', manifest.exports?.['./env-context'] === './lib/env-context.js', 'exports env-context');
check('immune-exports', manifest.exports?.['./immune'] === './lib/immune.js', 'exports immune');
check('metabolism-exports', manifest.exports?.['./metabolism'] === './lib/metabolism.js', 'exports metabolism');
check('metabolism-host-exports', manifest.exports?.['./metabolism-host'] === './lib/metabolism-host.js', 'exports metabolism-host');
check('retired-exports-removed', ['./verify', './taihe', './pnp', './engine', './store', './schema'].every((key) => manifest.exports?.[key] === undefined), 'no retired public exports');
check('detail-meta', (() => {
  try {
    const en = JSON.parse(fs.readFileSync(path.join(pkgDir, 'locale/en.json'), 'utf8'));
    const zh = JSON.parse(fs.readFileSync(path.join(pkgDir, 'locale/zh.json'), 'utf8'));
    return Boolean(en.meta?.title && en.meta?.description && zh.meta?.title && zh.meta?.description && fs.existsSync(path.join(pkgDir, 'docs', 'DETAIL.md')));
  } catch { return false; }
})(), 'locale + docs/DETAIL.md');

const libRoot = path.join(pkgDir, 'lib');
const sourceFiles = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(?:mjs|js)$/.test(entry.name)) sourceFiles.push(full);
  }
};
walk(libRoot);
const badImports = [];
for (const file of sourceFiles) {
  const text = fs.readFileSync(file, 'utf8');
  for (const match of text.matchAll(/(?:^|\n)\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g)) {
    const spec = match[1];
    if (!spec.startsWith('node:') && !spec.startsWith('.')) badImports.push(`${path.relative(pkgDir, file)} -> ${spec}`);
  }
}
check('runtime-imports-self-contained', badImports.length === 0, badImports.join('; ') || `${sourceFiles.length} runtime files`);
check('no-evolution-tool-overlap', !sourceFiles.some((file) => /weiyang_evolve|weiyang_models|model-gateway/.test(fs.readFileSync(file, 'utf8'))), 'engineering lib does not register evolution/model-gateway tools');
check('no-preset-glue-in-lib', !sourceFiles.some((file) => /dsh-agent-preset/.test(fs.readFileSync(file, 'utf8'))), 'engineering lib does not reference agent-preset rows');

if (!anchor) {
  check('loader-anchor', 'skip', 'app.asar is not readable by this Node runtime; use ELECTRON_RUN_AS_NODE=1');
} else {
  const req = createRequire(path.join(anchor, 'package.json'));
  let yaml;
  try {
    yaml = req('js-yaml');
    check('loader-anchor', true, anchor);
    check('js-yaml', true, req('js-yaml/package.json').version);
  } catch (error) {
    check('loader-anchor', false, String(error?.message || error));
  }
  if (yaml) {
    const JsType = new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: (source) => ({ __jsExpr: source }) });
    const schema = yaml.DEFAULT_SCHEMA.extend([JsType]);
    let doc;
    try {
      doc = yaml.load(fs.readFileSync(path.join(pkgDir, 'cordis.patch.yml'), 'utf8'), { schema, filename: 'cordis.patch.yml' });
      check('patch-yaml-parses', true, 'parsed');
    } catch (error) {
      check('patch-yaml-parses', false, String(error?.message || error));
    }
    if (doc) {
      const inserts = Array.isArray(doc) ? doc.flatMap((entry) => entry?.insert || []) : [];
      const rows = Object.fromEntries(inserts.map((row) => [row.id, row]));
      const patchText = fs.readFileSync(path.join(pkgDir, 'cordis.patch.yml'), 'utf8');
      check('rows-inserted-exactly-four', inserts.length === 4, inserts.map((row) => row.id).join(', '));
      check('row-ids-distinct', new Set(inserts.map((row) => row.id)).size === inserts.length, 'unique row ids');
      check('host-rows-local', rows['tool-weiyang']?.name === './lib/index.js' && rows['weiyang-env-context']?.name === './lib/env-context.js' && rows['weiyang-metabolism']?.name === './lib/metabolism-host.js' && rows['weiyang-immune']?.name === './lib/immune.js', `${rows['tool-weiyang']?.name} / ${rows['weiyang-env-context']?.name} / ${rows['weiyang-metabolism']?.name} / ${rows['weiyang-immune']?.name}`);
      check('host-rows-allowlist', Object.keys(rows).every((id) => ['tool-weiyang', 'weiyang-env-context', 'weiyang-metabolism', 'weiyang-immune'].includes(id)), Object.keys(rows).join(', '));
      check('env-context-preset-link', rows['weiyang-env-context']?.config?.presets?.includes('weiyang') && rows['weiyang-env-context']?.config?.includeSubagents === false, 'preset weiyang, no subagents');
      check('env-context-sensors', rows['weiyang-env-context']?.config?.sensors?.includes('goal') && rows['weiyang-env-context']?.config?.sensors?.includes('feedback') && rows['weiyang-env-context']?.config?.workspaceFiles === 2, 'goal..feedback sensors, 2 workspace files');
      check('env-context-budget', rows['weiyang-env-context']?.config?.optionalBudget === 220 && rows['weiyang-env-context']?.config?.maxChars === 480 && rows['weiyang-env-context']?.config?.workspaceListThreshold === 5, 'optionalBudget 220, maxChars 480, threshold 5');
      check('env-context-hardware', rows['weiyang-env-context']?.config?.hardware === true, 'coarse hw profile enabled');
      check('env-context-network', rows['weiyang-env-context']?.config?.network === true, 'network fluctuation line enabled');
      check('vision-config', rows['tool-weiyang']?.config?.vision?.enabled === true && rows['tool-weiyang']?.config?.vision?.ttlMs === 300000 && rows['tool-weiyang']?.config?.vision?.maxFrames === 12 && rows['tool-weiyang']?.config?.vision?.maxBytes === 25165824 && rows['tool-weiyang']?.config?.vision?.backfillEvents === 300 && rows['tool-weiyang']?.config?.vision?.autoInject === true && rows['tool-weiyang']?.config?.vision?.autoInjectFrames === 2 && rows['tool-weiyang']?.config?.vision?.autoInjectCooldownMs === 30000 && rows['tool-weiyang']?.config?.vision?.presets?.includes('weiyang'), 'visual memory: enabled, ttl 300s, 12 frames, 24MiB, backfill 300, auto-inject 2 frames/30s, preset weiyang');
      check('env-context-only-env', rows['weiyang-env-context']?.config?.methodHabits === undefined, 'only weiyang:env; no method-habits config');
      check('metabolism-config', rows['weiyang-metabolism']?.config?.enabled === true && rows['weiyang-metabolism']?.config?.presets?.includes('weiyang') && rows['weiyang-metabolism']?.config?.includeSubagents === false && Object.keys(rows['weiyang-metabolism']?.config || {}).sort().join(',') === 'enabled,includeSubagents,presets', 'observe-only row: enabled, presets weiyang, no subagents; no quota keys');
      check('immune-config', rows['weiyang-immune']?.config?.enabled === true && rows['weiyang-immune']?.config?.mode === 'enforce' && rows['weiyang-immune']?.config?.strikeThreshold === 2 && rows['weiyang-immune']?.config?.presets?.includes('weiyang') && rows['weiyang-immune']?.config?.includeSubagents === false, 'enforce, threshold 2, preset weiyang, no subagents');
      check('no-agent-preset-row', !inserts.some((row) => row.id.startsWith('preset-') || row.name === '@deepseek-ai/dsh-agent-preset'), 'no agent-preset row inserted');
      check('no-registry-default', !doc.some?.((entry) => entry?.id === 'agent-preset-registry'), 'does not change agent-preset-registry');
      check('no-overlap-rows', !rows['weiyang-model-gateway'] && !rows['preset-weiyang'] && !rows['weiyang-evolve'], 'no self-evolution plugin rows');
      check('retired-rows-absent', !rows['tool-weiyang-taihe'] && !rows['tool-weiyang-pnp'] && !rows['pnp-lab'] && !rows['pnp-lfp-lab'] && !rows['pnp-circuit-lab'], 'no Taihe-domain or PNP rows');
      check('patch-no-agent-preset', !patchText.includes('@deepseek-ai/dsh-agent-preset') && !/^\s*- id: preset-/m.test(patchText), 'patch declares no preset');
    }
  }
}

const skillText = fs.readFileSync(path.join(pkgDir, 'skills', 'weiyang-playbook', 'SKILL.md'), 'utf8');
const fmText = /^---\r?\n([\s\S]*?)\r?\n---/.exec(skillText)?.[1] || '';
const fm = Object.fromEntries(fmText.split(/\r?\n/).filter(Boolean).map((line) => {
  const index = line.indexOf(':');
  return [line.slice(0, index).trim(), line.slice(index + 1).trim().replace(/^['"]|['"]$/g, '')];
}));
check('skill-frontmatter', fm.name === 'weiyang-playbook' && typeof fm.description === 'string' && fm.description.length > 20, `${fm.name}/${fm.description?.length || 0} chars`);
check('skill-retained-tools', /weiyang_watch/.test(skillText) && /weiyang_check/.test(skillText) && /weiyang_scar/.test(skillText), 'watch/check/scar documented');
check('skill-no-retired-tools', !/weiyang_taihe|weiyang_verify|weiyang_gist|pnp_lab|pnp_lfp|pnp_circuit|weiyang_net/.test(skillText), 'no retired tool names in skill');

const passed = results.filter(([, status]) => status === 'PASS').length;
const skipped = results.filter(([, status]) => status === 'SKIP').length;
const failed = results.filter(([, status]) => status === 'FAIL');
for (const [name, status, detail] of results) console.log(`${status === 'PASS' ? 'PASS' : status === 'SKIP' ? 'SKIP' : 'FAIL'}  ${name}  ${detail}`);
console.log(`\n${passed} passed, ${failed.length} failed, ${skipped} skipped`);
if (failed.length) {
  for (const [name, , detail] of failed) console.error(`FAIL: ${name} — ${detail}`);
  process.exit(1);
}
