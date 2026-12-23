import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import { HttpError } from './util.ts'

const MODEL = 'claude-opus-5-6'
const BETAS = ['server-side-fallback-2026-07-01']
export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)

let _client: Anthropic | null = null
function client() {
  if (!aiEnabled()) throw new HttpError(503, 'A IA não esta configurada. Peca ao administrador para definir a chave em ANTHROPIC_API_KEY.')
  return (_client ??= new Anthropic())
}

function fail(e: unknown): never {
  if (e instanceof HttpError) throw e
  if (e instanceof Anthropic.AuthenticationError) throw new HttpError(503, 'A chave da IA e inválida.')
  if (e instanceof Anthropic.RateLimitError) throw new HttpError(503, 'A IA está ocupada agora. Tente de novo em instantes.')
  if (e instanceof Anthropic.APIError) throw new HttpError(502, 'A IA não respondeu. Tente de novo ou preencha manualmente.')
  throw new HttpError(502, 'Não foi possível interpretar a resposta da IA. Preencha manualmente.')
}

type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'
type FileBlock = Anthropic.Beta.BetaContentBlockParam
function fileBlock(mime: string, base64: string): FileBlock {
  if (mime === 'application/pdf') return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } }
  return { type: 'image', source: { type: 'base64', media_type: mime as ImageMime, data: base64 } }
}

async function structured<T extends z.ZodType>(schema: T, system: string, content: FileBlock[], effort: 'low' | 'medium' = 'low'): Promise<z.infer<T>> {
  try {
    const res = await client().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: BETAS,
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content }],
      output_config: { effort, format: zodOutputFormat(schema) },
    })
    if (res.stop_reason !== 'end_turn' || !res.parsed_output) throw new HttpError(502, 'A IA não conseguiu concluir. Preencha manualmente.')
    return res.parsed_output as z.infer<T>
  } catch (e) { fail(e) }
}

/** Descreve em uma ou duas frases a avaria visível na foto. */
export async function describeDamage(mime: string, base64: string): Promise<string> {
  const out = await structured(
    z.object({ description: z.string() }),
    'Você ajuda uma estética automotiva a registrar o estado do veículo na entrada. Descreva em português do Brasil, em uma ou duas frases objetivas, a avaria visível na foto: tipo (risco, amassado, trinca, mancha, pintura queimada etc.), local no veículo e tamanho aproximado. Não invente o que não aparece. Se não houver avaria visível, diga "Sem avaria aparente nesta foto."',
    [fileBlock(mime, base64), { type: 'text', text: 'Descreva a avaria desta foto.' }])
  return out.description.trim()
}

const InvoiceSchema = z.object({
  supplier: z.string(),
  invoice_number: z.string(),
  date: z.string().describe('Data de emissão no formato YYYY-MM-DD, ou vazio'),
  total: z.number(),
  items: z.array(z.object({
    description: z.string(),
    quantity: z.number().describe('Quantidade de embalagens compradas'),
    pack_size: z.number().describe('Conteúdo de cada embalagem na unidade base: ml para liquidos, g para sólidos e pastas, 1 para itens contados'),
    unit: z.enum(['ml', 'g', 'un']),
    total: z.number().describe('Valor total da linha em reais'),
  })),
})
export type InvoiceDraft = z.infer<typeof InvoiceSchema>

/** Le uma nota ou cupom (PDF ou foto) e devolve os itens em unidade base. */
export function parseInvoiceFile(mime: string, base64: string): Promise<InvoiceDraft> {
  return structured(
    InvoiceSchema,
    'Você extrai dados de notas fiscais e cupons de compra de produtos de estética automotiva no Brasil. Extraia exatamente o que esta no documento. Converta o conteúdo de cada embalagem para a unidade base: litros para ml (5 L = 5000), quilos para g (1 kg = 1000). Itens contados (panos, esponjas, boinas) usam unidade "un" e pack_size igual a quantidade de peças por embalagem. Valores em reais com ponto decimal.',
    [fileBlock(mime, base64), { type: 'text', text: 'Extraia fornecedor, número, data, total e os itens desta nota.' }], 'medium')
}

/** Sugere a ficha técnica (consumo por execução, porte P) de um serviço. */
export async function suggestRecipe(service: { name: string; description?: string | null }, products: { id: number; name: string; unit: string }[]) {
  const out = await structured(
    z.object({ items: z.array(z.object({ product_id: z.number(), qty: z.number(), reason: z.string() })) }),
    'Você e um especialista em estética automotiva. Dado um serviço e a lista de produtos em estoque, estime o consumo tipico de cada produto usado em UMA execução do serviço em um carro hatch ou sedan, já considerando a diluição usual do produto concentrado. Use a unidade informada de cada produto (ml, g ou un). Inclua apenas os produtos realmente usados nesse serviço. Em "reason" explique em uma frase curta em portugues. São estimativas iniciais que o gestor vai ajustar.',
    [{ type: 'text', text: JSON.stringify({ serviço: service, produtos: products }) }], 'medium')
  const ids = new Set(products.map(p => p.id))
  return out.items.filter(i => ids.has(i.product_id) && i.qty > 0)
}

const OffersSchema = z.object({
  offers: z.array(z.object({ store: z.string(), title: z.string(), price: z.number(), pack: z.string(), url: z.string() })),
})
/** Busca ofertas do produto em lojas online brasileiras, da mais barata para a mais cara. */
export async function searchPrices(term: string) {
  try {
    const res = await client().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: BETAS,
      fallbacks: 'default',
      system: 'Você pesquisa preços de produtos de estética automotiva em lojas online do Brasil. Use a busca na web e devolva até 8 ofertas reais e atuais do produto pedido ou de equivalente direto (mesma marca e linha, ou mesma função e volume), com o preço em reais, a embalagem e o link da página do produto. Nunca invente preço nem link: liste apenas o que encontrou.',
      tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 5, user_location: { type: 'approximate', country: 'BR' } }],
      messages: [{ role: 'user', content: `Produto: ${term}` }],
      output_config: { effort: 'low', format: zodOutputFormat(OffersSchema) },
    })
    if (res.stop_reason !== 'end_turn' || !res.parsed_output) return []
    return (res.parsed_output as z.infer<typeof OffersSchema>).offers.filter(o => o.price > 0 && /^https?:\/\//.test(o.url)).sort((a, b) => a.price - b.price)
  } catch (e) { fail(e) }
}
