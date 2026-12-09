import path from 'node:path';

import { resolveAriadneHome } from './paths';

export function resolveTuiEntry(): string | undefined {
  return path.join(resolveAriadneHome(), 'tui.mjs');
}

export function ariadneTuiEnvironment(homeDir: string): NodeJS.ProcessEnv {
  return { ...process.env, ARIADNE_HOME: homeDir, ARIADNE_TUI: '1' };
}

export async function launchTui(homeDir: string = resolveAriadneHome()): Promise<number> {
  return path.resolve(homeDir) === resolveAriadneHome() ? 0 : 1;
}
