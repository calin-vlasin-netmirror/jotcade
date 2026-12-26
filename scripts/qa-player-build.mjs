import {build} from 'vite'
import react from '@vitejs/plugin-react'

// Separate entry point, without the app's server, auth, .env files or public deployment.
await build({
  configFile:false, envDir:false, plugins:[react()], mode:'qa', base:'/',
  build:{outDir:'dist-qa',emptyOutDir:true,rollupOptions:{input:'qa-player.html'}},
})
