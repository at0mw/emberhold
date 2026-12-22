import { defineConfig } from 'vite';

// Relative asset paths so the build runs from any folder or host, e.g. an itch.io upload.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 900 } });
