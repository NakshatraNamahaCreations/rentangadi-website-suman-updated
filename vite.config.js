import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const LOCAL = 'http://localhost:8000'
const HOSTED = 'https://newapi.rentangadi.in'

/**
 * Which backend this dev server talks to.
 *
 * The local one is preferred: it is where the newest code runs, and the
 * enquiry list only reports how far each enquiry got (pipelineStatus) there.
 * But it is not always running, and when it is not, every call used to fail
 * with ECONNREFUSED and the page showed "Unexpected end of JSON input" - an
 * error that says nothing about the real cause. So it is checked once at
 * startup and the hosted backend is used when it is not answering.
 *
 * The check runs at startup only. Start the local backend first, or restart
 * `npm run dev` after you do, to be served by it.
 *
 * Skipped entirely when VITE_API_BASE is set, because then the browser calls
 * that host directly and nothing goes through this proxy - probing a backend
 * that will not be used would only print a line saying the opposite of what
 * is happening.
 */
const pickTarget = async () => {
  try {
    const stop = AbortSignal.timeout(1500)
    await fetch(LOCAL + '/api/quotations/TotalNumberOfquotation', { signal: stop })
    console.log('\n  API → local backend (' + LOCAL + ')\n')
    return LOCAL
  } catch {
    console.log(
      '\n  API → hosted backend (' +
        HOSTED +
        ')\n  The local backend is not answering on ' +
        LOCAL +
        '.\n  Start it and restart this dev server to use it instead.\n'
    )
    return HOSTED
  }
}

// https://vite.dev/config/
export default defineConfig(async ({ mode }) => {
  /* Only the API base matters here, and it is a VITE_ name, so the third
     argument is left at its default. */
  const { VITE_API_BASE } = loadEnv(mode, process.cwd())

  if (VITE_API_BASE) {
    console.log('')
    console.log('  API → ' + VITE_API_BASE + ' (VITE_API_BASE, proxy unused)')
    console.log('')
  }

  const target = VITE_API_BASE ? HOSTED : await pickTarget()

  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          secure: target.startsWith('https'),
        },
      },
    },
  }
})
