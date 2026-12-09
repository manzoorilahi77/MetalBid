import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' + hash routes: the static build works from any sub-path or file host.
export default defineConfig({ base: './', plugins: [react()] })
