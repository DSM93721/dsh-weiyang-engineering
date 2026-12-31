// Bundle and preset audit for the engineering plugin. Loader-level checks need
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
check('manifest-version', manifest.version === '0.1.0', manifest.version);
check('manifest-bundle-patch', manifest.dsh?.bundle?.patch === './cordis.patch.yml', manifest.dsh?.bundle?.patch);
check('manifest-engines-dsh', typeof manifest.engines?.dsh === 'string' && manifest.engines.dsh.includes('0.4.0-rc.2'), manifest.engines?.dsh);
check('zero-custom-dependencies', !manifest.dependencies && !manifest.optionalDependencies && !manifest.peerDependencies, 'no dependencies/optionalDependencies/peerDependencies');
check('files-include-skill', manifest.files?.includes('skills') && fs.existsSync(path.join(pkgDir, 'skills', 'weiyang-playbook', 'SKILL.md')), 'skills/weiyang-playbook/SKILL.md');
check('locale-exports', manifest.exports?.['./locale/*.json'] === './locale/*.json' && manifest.exports?.['./icon'] === './icon.svg', 'exports present');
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
      check('rows-inserted-exactly-three', inserts.length === 3, inserts.map((row) => row.id).join(', '));
      check('row-ids-distinct', new Set(inserts.map((row) => row.id)).size === inserts.length, 'unique row ids');
      check('tool-rows-local', rows['tool-weiyang']?.name === './lib/index.js' && rows['tool-weiyang-taihe']?.name === './lib/taihe/index.js', `${rows['tool-weiyang']?.name} / ${rows['tool-weiyang-taihe']?.name}`);
      check('no-registry-default', !doc.some?.((entry) => entry?.id === 'agent-preset-registry'), 'does not change agent-preset-registry');
      check('no-overlap-rows', !rows['weiyang-model-gateway'] && !rows['preset-weiyang'] && !rows['weiyang-evolve'], 'no self-evolution plugin rows');
      const cfg = rows['preset-engineering']?.config || {};
      check('preset-row', rows['preset-engineering']?.name === '@deepseek-ai/dsh-agent-preset', rows['preset-engineering']?.name);
      check('preset-meta', cfg.id === 'engineering' && cfg.name === '未央·工程' && typeof cfg.description === 'string' && cfg.description.length > 20 && cfg.order === 8, `${cfg.id}/${cfg.name}/order=${cfg.order}`);
      const plugins = Array.isArray(cfg.plugins) ? cfg.plugins : [];
      const byId = Object.fromEntries(plugins.map((row) => [row.id, row]));
      const planning = byId.planning?.config || [];
      const allRows = [...plugins, ...planning];
      const allIds = allRows.map((row) => row.id);
      check('native-engineering-rows', ['tool-bash', 'tool-pwsh', 'tool-fs', 'tool-fs-search', 'tool-web', 'tool-goal', 'tool-schedule', 'tool-skill', 'tool-todo', 'tool-ask-user'].every((id) => Boolean(byId[id])), allIds.join(', '));
      check('no-evolution-rows-in-preset', !byId['weiyang-model-gateway'] && !byId['weiyang-evolve'] && !byId['tool-weiyang-flow'], 'no overlapping preset rows');
      check('skill-dir-configured', Array.isArray(byId['skill-filesystem']?.config?.customSkillDirs) || typeof byId['skill-filesystem']?.config?.customSkillDirs === 'object', 'customSkillDirs expression present');
      const persona = String(byId.persona?.config?.prefix || '');
      check('persona-engineering-focus', /工程|计算|电脑操作|搜索/.test(persona) && /weiyang_check/.test(persona) && /weiyang_taihe/.test(persona) && /weiyang_gist/.test(persona), `${persona.length} chars`);
      check('persona-no-removed-method', !/probe:priority|成本最小|速度最快|判别力 ×|速度系数/.test(persona), 'no removed probe ranking language');
      check('preset-not-default', !doc.some?.((entry) => entry?.id === 'agent-preset-registry'), 'engineering preset is selectable, not default');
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
check('skill-no-removed-method', !/probe:priority|成本最小|速度最快|判别力 ×|速度系数/.test(skillText), 'no removed cost/speed probe method');

const passed = results.filter(([, status]) => status === 'PASS').length;
const skipped = results.filter(([, status]) => status === 'SKIP').length;
const failed = results.filter(([, status]) => status === 'FAIL');
for (const [name, status, detail] of results) console.log(`${status === 'PASS' ? 'PASS' : status === 'SKIP' ? 'SKIP' : 'FAIL'}  ${name}  ${detail}`);
console.log(`\n${passed} passed, ${failed.length} failed, ${skipped} skipped`);
if (failed.length) {
  for (const [name, , detail] of failed) console.error(`FAIL: ${name} — ${detail}`);
  process.exit(1);
}
