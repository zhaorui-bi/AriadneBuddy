import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

export interface Skill {
  readonly name: string;
  readonly description: string;
  readonly content: string;
  readonly source: string;
}

function parseFrontmatter(content: string): { name?: string; description?: string; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(content);
  if (match === null) return { body: content };
  const fields: Record<string, string> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const index = line.indexOf(':');
    if (index < 0) continue;
    fields[line.slice(0, index).trim()] = line.slice(index + 1).trim().replace(/^['"]|['"]$/g, '');
  }
  return { name: fields['name'], description: fields['description'], body: content.slice(match[0].length) };
}

export function discoverSkills(directories: readonly string[]): Skill[] {
  const skills: Skill[] = [];
  const seen = new Set<string>();
  for (const directory of directories) {
    if (!existsSync(directory)) continue;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = path.join(directory, entry.name, 'SKILL.md');
      if (!existsSync(file)) continue;
      const content = readFileSync(file, 'utf8');
      const parsed = parseFrontmatter(content);
      if (parsed.name === undefined || parsed.description === undefined) continue;
      if (seen.has(parsed.name)) continue;
      seen.add(parsed.name);
      skills.push({ name: parsed.name, description: parsed.description, content, source: file });
    }
  }
  return skills;
}

export function loadSkill(skills: readonly Skill[], name: string): Skill | undefined {
  return skills.find((skill) => skill.name === name);
}
