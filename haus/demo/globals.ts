// Ambiente mínimo de Node para o servidor rodar dentro do navegador (só na demonstração).
import { Buffer } from 'buffer'
const g = globalThis as any
g.Buffer ??= Buffer
g.process ??= { env: {}, exit() {} }
g.__hausFiles ??= new Map<string, string>()
