import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

// better-sqlite3 的二进制跟 Node ABI 绑定，切换 20/22 后必须重编一次
try {
  new (require('better-sqlite3'))(':memory:').close();
} catch {
  console.log(`better-sqlite3 与当前 Node ${process.versions.node} 不匹配，重新编译…`);
  const { status } = spawnSync(pnpm, ['rebuild', 'better-sqlite3'], { stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
}
