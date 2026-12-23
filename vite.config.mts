import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// React Fast Refresh injects an inline preamble in development only. Keep the
// production CSP strict while allowing that dev-only inline script.
function devOnlyInlineScriptCsp(): Plugin {
  return {
    name: 'gymflow-dev-inline-script-csp',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace("script-src 'self';", "script-src 'self' 'unsafe-inline';");
    }
  };
}

export default defineConfig({
  plugins: [react(), devOnlyInlineScriptCsp()],
  resolve: {
    alias: [
      // Keep the browser bundle off Zod's eval-based JIT probe so the strict
      // CSP policy does not receive expected securitypolicyviolation reports.
      { find: /^zod$/, replacement: resolve(import.meta.dirname, 'src/lib/zod.ts') },
      { find: '@shared', replacement: resolve(import.meta.dirname, 'shared') }
    ]
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
