// The one Node call the tests use (color.test.ts reads styles.css); declared here so the app's types stay browser-only.
declare module 'node:fs' {
  export function readFileSync(path: URL, encoding: 'utf8'): string;
}
