import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve('.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 1000,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                priority: 30,
                test: /node_modules[\\/](react|react-dom)[\\/]/,
              },
              {
                name: 'vendor-ui',
                priority: 25,
                test: /node_modules[\\/](lucide-react|motion)[\\/]/,
              },
              {
                name: 'vendor-supabase',
                priority: 25,
                test: /node_modules[\\/]@supabase[\\/]/,
              },
              {
                name: 'starter-shared',
                priority: 20,
                minSize: 0,
                test: /[\\/]src[\\/](data[\\/]venues[\\/]extraZoneVenues|lib[\\/](slugify|dishImageRegistry))/,
              },
              {
                name: 'data-venues',
                priority: 10,
                test: /[\\/]src[\\/](data[\\/]venues[\\/](?!extraZoneVenues)|lib[\\/]seedData)/,
              },
            ],
          },
        },
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
