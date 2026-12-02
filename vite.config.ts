import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// In development, serve /api/inspect from the same handler Vercel runs in production.
const localApi = (): Plugin => ({
  name: 'local-api',
  configureServer(server) {
    server.middlewares.use('/api/inspect', async (req, res) => {
      const mod = await server.ssrLoadModule('/api/inspect.ts')
      req.url = `/api/inspect${req.url ?? ''}`
      await mod.default(req, res)
    })
  },
})

export default defineConfig({
  plugins: [react(), localApi()],
})
