import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Wormhole Serpent's engine fingerprint: a short hash of engine.js as it
// is on disk. The server only scores a run by playing it again, so the page
// and the server have to be running the very same engine. A page loaded
// before an update (a phone keeps a tab for days) would play by the old
// rules, and the server's replay of it, by the new ones, would come out
// different: a length of 15 on the phone scored as 2.
//
// So both work this out from the same file: the server when it starts
// (backend/utils/serpent.js), and the page's build (frontend/vite.config.js,
// as `virtual:serpent-engine`). The page sends it with every run it starts,
// and the server refuses a run from a page whose engine isn't its own.
// Any change to engine.js changes it, comments too: at worst a page is asked
// to reload when it didn't strictly need to. Node only: the page never
// imports this file, only what its build made of it.

export const ENGINE_FILE = fileURLToPath(new URL('./engine.js', import.meta.url))

// The line endings don't count, so a Windows checkout and a Linux one agree.
export function engineFingerprint() {
  const source = readFileSync(ENGINE_FILE, 'utf8').replace(/\r\n/g, '\n')
  return createHash('sha256').update(source).digest('hex').slice(0, 16)
}
