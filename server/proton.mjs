import { fork } from 'node:child_process'
import { googleFolder } from './google-drive.mjs'
export const isProtonShare = (url) =>
  /^https:\/\/drive\.proton\.me\/urls\/[a-z0-9_-]+\/?#[a-z0-9_-]+$/i.test(url)
let active = false
export function fetchPressKit(url) {
  if ((!isProtonShare(url) && !googleFolder(url)) || active)
    throw Error('Share unavailable')
  return new Promise((resolve, reject) => {
    const child = fork(new URL('./proton-browser.mjs', import.meta.url), [], {
      execArgv: [],
      serialization: 'advanced',
      silent: true,
      ...(process.getuid?.() === 0 ? { uid: 65534, gid: 65534 } : {}),
      env: {
        PATH: '/usr/local/bin:/usr/bin:/bin',
        BUCKO_CHROMIUM: process.env.BUCKO_CHROMIUM,
      },
    })
    active = true
    const files = []
    let done
    const timer = setTimeout(() => child.kill(), 100000)
    child.on('message', (m) => {
      if (m.done) done = m
      else if (Buffer.isBuffer(m.bytes)) files.push(m)
    })
    child.on('error', reject)
    child.once('close', () => {
      active = false
      clearTimeout(timer)
      if (files.length) resolve({ files, skipped: done?.skipped ?? 1 })
      else reject(Error('No supported files'))
    })
    child.send(url)
  })
}
