import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { previewPlugin } from './server/preview'
import { version } from './package.json'

const builtAt = new Date().toISOString().slice(0,19).replace('T',' ')
export default defineConfig(({mode}) => ({
  ...(mode === 'hostedproduction' ? {envDir: false as const, build: {outDir: '.tmp/dist-production'}} : {}),
  plugins: [react({jsxImportSource: '/src/i18n'}), mode !== 'hostedproduction' && previewPlugin(), {
    name:'jotcade-build-time',
    generateBundle(){
      this.emitFile({type:'asset',fileName:'build-time.txt',source:builtAt})
    },
  }],
  // Embedded in the bundle so an older open tab keeps its own build identity.
  define: {
    'import.meta.env.JOTCADE_VERSION': JSON.stringify(version),
    'import.meta.env.JOTCADE_BUILT_AT': JSON.stringify(builtAt),
  },
  server: {
    watch: { ignored: ['**/test-results/**', '**/playwright-report/**', '**/.tmp/**'] },
  },
  test: { include: ['src/**/*.test.ts', 'server/**/*.test.ts'], setupFiles: ['src/test-pause.ts'] },
}))
