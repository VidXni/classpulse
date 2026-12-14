  // Detect the reply language from the message's script.
  // Sinhala and Tamil have their own Unicode blocks, so detection is exact
  // when the user writes in those scripts. Latin text could be English or
  // romanised Sinhala/Tamil ("Singlish"), so it falls back to the profile.
export type Lang = 'en' | 'si' | 'ta'

const SINHALA = /[඀-෿]/
const TAMIL = /[஀-௿]/

export function detectLanguage(text: string, fallback: string): Lang {
  if (SINHALA.test(text)) return 'si'
  if (TAMIL.test(text)) return 'ta'
  // Explicit switch commands, e.g. "/si how is 4B?"
  const cmd = text.trim().match(/^\/(en|si|ta)\b/i)
  if (cmd) return cmd[1].toLowerCase() as Lang
  if (fallback === 'si' || fallback === 'ta' || fallback === 'en') {
    // Clearly English text stays English even if the profile says si/ta.
    return /^[\x00-\x7F]*$/.test(text) && /\b(the|how|what|which|is|are|show|class|student)\b/i.test(text)
      ? 'en'
      : (fallback as Lang)
  }
  return 'en'
}