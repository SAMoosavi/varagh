import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Dev-only browser bridge (plan D2): `POST /__engine` pipes one JSON request per line to
 * `crates/hokm-engine/src/bin/devbridge.rs`, so the preview runs the real Rust engine.
 * `apply: 'serve'` keeps it out of the production build.
 *
 * Each call owns one engine, so a second path (`/__engine2`) gives `e2e/wake.spec.ts` a match of
 * its own instead of resetting `e2e/match.spec.ts`'s match mid-hand; `/__engine3` does the same
 * for `e2e/shelem.spec.ts`, `/__engine4` for `e2e/bidel.spec.ts` and `/__engine5` for
 * `e2e/pasur.spec.ts`.
 */
function devBridge(path = '/__engine'): Plugin {
  const queue: { body: string; reply: (json: string) => void }[] = []
  let child: ChildProcessWithoutNullStreams | undefined
  let out = ''

  const send = (): void => {
    const head = queue[0]
    if (head && child) child.stdin.write(`${head.body.replaceAll('\n', ' ')}\n`)
  }

  const start = (): ChildProcessWithoutNullStreams => {
    out = ''
    const proc = spawn('cargo', ['run', '--quiet', '--bin', 'devbridge'], {
      stdio: 'pipe',
    })
    // A dead child must answer every pending request instead of leaving it hanging, and a spawn
    // failure must not surface as an unhandled 'error' event that takes the dev server down.
    const stop = (reason: string): void => {
      if (child === proc) child = undefined
      for (const pending of queue.splice(0)) pending.reply(JSON.stringify({ error: reason }))
    }
    proc.stderr.pipe(process.stderr)
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (chunk: string) => {
      out += chunk
      let cut = out.indexOf('\n')
      while (cut >= 0) {
        const line = out.slice(0, cut)
        out = out.slice(cut + 1)
        queue.shift()?.reply(line)
        send()
        cut = out.indexOf('\n')
      }
    })
    proc.on('error', (error) => stop(String(error)))
    proc.on('exit', () => stop('dev bridge exited'))
    return proc
  }

  return {
    name: 'varagh:dev-bridge',
    apply: 'serve',
    configureServer(server) {
      server.httpServer?.on('close', () => {
        child?.kill()
        child = undefined
      })
      server.middlewares.use(path, (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end()
          return
        }
        let body = ''
        req.setEncoding('utf8')
        req.on('data', (chunk: string) => {
          body += chunk
          if (body.length > 64 * 1024) req.destroy()
        })
        req.on('end', () => {
          child ??= start()
          queue.push({
            body,
            reply: (json) => {
              res.setHeader('content-type', 'application/json')
              res.end(json)
            },
          })
          if (queue.length === 1) send()
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    devBridge(),
    devBridge('/__engine2'),
    devBridge('/__engine3'),
    devBridge('/__engine4'),
    devBridge('/__engine5'),
  ],
  clearScreen: false,
  server: { port: 1420, strictPort: true, host: '127.0.0.1' },
  build: { target: 'es2022' },
})
