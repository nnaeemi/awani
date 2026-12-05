import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL as NodeURL } from 'node:url'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new NodeURL('./src', import.meta.url)),
      '@/components': fileURLToPath(new NodeURL('./src/components', import.meta.url)),
      '@/styles': fileURLToPath(new NodeURL('./src/styles', import.meta.url)),
      '@/utils': fileURLToPath(new NodeURL('./src/utils', import.meta.url)),
      '@/hooks': fileURLToPath(new NodeURL('./src/hooks', import.meta.url)),
      '@/types': fileURLToPath(new NodeURL('./src/types', import.meta.url)),
      '@/services': fileURLToPath(new NodeURL('./src/services', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          // Admin functionality - only loaded for /admin routes
          if (id.includes('src/services/admin') || 
              id.includes('src/services/firebase-admin') ||
              id.includes('src/services/adminService') ||
              id.includes('src/services/contentStorage-admin') ||
              id.includes('src/components/Admin')) {
            return 'admin';
          }
          
          // Public functionality - loaded for all public routes
          if (id.includes('src/services/public') ||
              id.includes('src/services/firebase') ||
              id.includes('src/services/dataLoader') ||
              id.includes('src/services/availabilityService')) {
            return 'public';
          }
          
          // React and common libraries
          if (id.includes('node_modules/react') ||
              id.includes('node_modules/react-dom') ||
              id.includes('node_modules/react-router') ||
              id.includes('node_modules/react-helmet')) {
            return 'vendor';
          }
          
          // UI components and utilities
          if (id.includes('src/components/Button') ||
              id.includes('src/components/Input') ||
              id.includes('src/components/Layout') ||
              id.includes('src/components/SEO') ||
              id.includes('src/utils') ||
              id.includes('src/hooks')) {
            return 'ui';
          }
          
          // Default chunk for everything else
          return undefined;
        }
      }
    }
  },
  server: {
    port: 3000,
    open: true,
  },
  preview: {
    port: 3000,
    // Configure preview server for SPA routing
    host: true
  },
})
