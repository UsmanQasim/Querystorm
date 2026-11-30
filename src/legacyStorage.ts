// The app used to be called ArchSim and saved data under "archsim:" keys.
// Move anything saved under the old keys so nobody loses their progress.
try {
  const OLD = 'arch' + 'sim:'
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k?.startsWith(OLD)) keys.push(k)
  }
  for (const k of keys) {
    const next = 'querystorm:' + k.slice(OLD.length)
    const v = localStorage.getItem(k)
    if (v !== null && localStorage.getItem(next) === null) localStorage.setItem(next, v)
    localStorage.removeItem(k)
  }
} catch {
  // storage blocked (private mode etc.) — nothing to migrate
}

export {}
