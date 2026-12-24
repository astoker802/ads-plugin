// "Arquivos" enviados na demonstração ficam na memória da aba, como endereços blob:.
const files: Map<string, string> = (globalThis as any).__hausFiles
const name = (p: string) => p.split('/').pop() || ''
const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', xml: 'application/xml' }
export default {
  mkdirSync() {},
  writeFileSync(p: string, data: Uint8Array) { files.set(name(p), URL.createObjectURL(new Blob([data as BlobPart], { type: MIME[name(p).split('.').pop() || ''] }))) },
  unlinkSync(p: string) { const u = files.get(name(p)); if (u) URL.revokeObjectURL(u); files.delete(name(p)) },
  existsSync: (p: string) => files.has(name(p)),
}
