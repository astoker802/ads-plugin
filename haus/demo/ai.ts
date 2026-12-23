// A demonstração não chama a IA: as telas mostram o mesmo aviso de quando não há chave configurada.
import { HttpError } from '../server/lib/util.ts'
export type { InvoiceDraft } from '../server/lib/ai.ts'
const off = (): never => { throw new HttpError(503, 'A IA não está ligada nesta demonstração.') }
export const aiEnabled = () => false
export const describeDamage = async (..._: unknown[]): Promise<any> => off()
export const parseInvoiceFile = async (..._: unknown[]): Promise<any> => off()
export const suggestRecipe = async (..._: unknown[]): Promise<any> => off()
export const searchPrices = async (..._: unknown[]): Promise<any> => off()
