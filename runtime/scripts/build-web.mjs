#!/usr/bin/env node

import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const runtimeRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const productRoot = path.resolve(runtimeRoot, '..');
const theme = path.join(runtimeRoot, 'theme');
const web = path.join(runtimeRoot, 'web');
mkdirSync(path.join(web, 'assets'), { recursive: true });

for (const file of [
  'programs.html', 'programs.css', 'programs.js',
  'campaigns.html', 'campaigns.css', 'campaigns.js',
  'capabilities.html', 'capabilities.css', 'capabilities.js',
  'research-desk.html', 'research-desk.css', 'research-desk.js',
]) {
  copyFileSync(path.join(theme, file), path.join(web, file));
}
copyFileSync(path.join(theme, 'appearance.css'), path.join(web, 'assets', 'ariadne-appearance.css'));
copyFileSync(path.join(productRoot, 'build', 'logo.svg'), path.join(web, 'ariadne-logo.svg'));
const icon = path.join(productRoot, 'build', 'icon.ico');
if (existsSync(icon)) copyFileSync(icon, path.join(web, 'favicon.ico'));
console.log('web: Ariadne-native shell and branded workspaces synchronized');
