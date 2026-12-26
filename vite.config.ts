import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  base: '/courtmatch-analytics/',
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'normalize-scroll-lock-css',
      apply: 'build',
      enforce: 'pre',
      transform(code, id) {
        // Vite emits these escaped CSS separators as space-only lines in the tracked bundle.
        if (!id.includes('/react-remove-scroll-bar/dist/')) return;
        return { code: code.replaceAll('\\n  \\n', '\\n\\n'), map: null };
      },
    },
  ],
  build: {
    // Public contains development JSON placeholders. Copy only reviewed assets after the build.
    copyPublicDir: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: { input: { index: 'app.html' } },
  },
});
