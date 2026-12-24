const join = (...p: string[]) => p.join('/').replace(/\/+/g, '/')
const basename = (p: string) => p.split(/[/\\]/).pop() || ''
const extname = (p: string) => { const b = basename(p), i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : '' }
export default { join, resolve: join, basename, extname, normalize: (p: string) => p }
