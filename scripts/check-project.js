import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const EXCLUDED = new Set(['node_modules', '.git']);
const sourceFiles = [];

// Recorre el repositorio sin entrar en dependencias ni carpetas de control de versiones.
async function collectJavaScript(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (EXCLUDED.has(entry.name)) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) await collectJavaScript(fullPath);
    else if (entry.isFile() && entry.name.endsWith('.js')) sourceFiles.push(fullPath);
  }
}

await collectJavaScript(ROOT);
const failures = [];
for (const filePath of sourceFiles) {
  const result = spawnSync(process.execPath, ['--check', filePath], { encoding: 'utf8' });
  if (result.status !== 0) failures.push({ filePath, output: result.stderr || result.stdout });
}

const packageJson = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
console.log(`CreatorBrain · revisión sintáctica de ${sourceFiles.length} archivos JavaScript`);
if (failures.length) {
  for (const failure of failures) console.error(`\nERROR: ${path.relative(ROOT, failure.filePath)}\n${failure.output}`);
  process.exitCode = 1;
} else {
  console.log('OK: no se detectaron errores sintácticos.');
  console.log(`Node requerido: ${packageJson.engines?.node || 'no especificado'}`);
}
