  // Load the strategy notes into the database with their embeddings.
  //
  // Run from the repo root (after editing strategies.md, run it again):
  //   deno run -A --env-file=.env supabase/seed/embed.ts
  //
  // What it does: reads strategies.md, splits it into notes, cuts long notes
  // into ~500-character chunks, embeds each chunk with the SAME model and size
  // the search_strategies tool uses (shared embed() function), then replaces
  // all rows in strategy_docs and doc_chunks.
import { serviceClient } from '../functions/_shared/auth.ts'
import { gemini } from '../functions/_shared/gemini.ts'
import { embed } from '../functions/_shared/tools.ts'

const CHUNK_CHARS = 500

interface Note {
  title: string
  skill: string
  body: string
}

function parseNotes(markdown: string): Note[] {
  const withoutComments = markdown.replace(/<!--[\s\S]*?-->/g, '')
  return withoutComments
    .split(/^# /m)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const [titleLine, ...rest] = block.split('\n')
      const text = rest.join('\n').trim()
      const skill = text.match(/^Skill:\s*(.+)$/m)?.[1].trim() ?? ''
      const body = text.replace(/^Skill:.*$/m, '').trim()
      return { title: titleLine.trim(), skill, body }
    })
}

// Split on sentence ends so no chunk cuts a sentence in half.
function chunk(text: string): string[] {
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text]
  const chunks: string[] = []
  let current = ''
  for (const s of sentences) {
    if ((current + s).length > CHUNK_CHARS && current) {
      chunks.push(current.trim())
      current = ''
    }
    current += s
  }
  if (current.trim()) chunks.push(current.trim())
  return chunks
}

const db = serviceClient()
const ai = gemini()

const notes = parseNotes(await Deno.readTextFile(new URL('./strategies.md', import.meta.url)))
console.log(`Parsed ${notes.length} notes`)
if (notes.length === 0) throw new Error('No notes found in strategies.md')

// Replace everything (chunks are deleted with their docs by the foreign key cascade).
const del = await db.from('strategy_docs').delete().not('id', 'is', null)
if (del.error) throw new Error(`delete failed: ${del.error.message}`)

let chunkCount = 0
for (const note of notes) {
  const { data: doc, error } = await db
    .from('strategy_docs')
    .insert({ title: note.title, language: 'en', body: note.body })
    .select('id')
    .single()
  if (error) throw new Error(`insert doc "${note.title}": ${error.message}`)

  const pieces = chunk(note.body)
  for (let i = 0; i < pieces.length; i++) {
    // Title + skill are embedded with the text, so "help a child focus" matches focus notes.
    const textToEmbed = `${note.title}\nSkill: ${note.skill}\n${pieces[i]}`
    const vector = await embed(ai, textToEmbed)
    const ins = await db.from('doc_chunks').insert({
      doc_id: doc.id,
      chunk_index: i,
      content: pieces[i],
      embedding: JSON.stringify(vector),
    })
    if (ins.error) throw new Error(`insert chunk "${note.title}" #${i}: ${ins.error.message}`)
    chunkCount++
    await new Promise((r) => setTimeout(r, 250)) // stay well under free-tier rate limits
  }
  console.log(`  ${note.title} (${pieces.length} chunk${pieces.length > 1 ? 's' : ''})`)
}

console.log(`\nDone: ${notes.length} notes, ${chunkCount} chunks embedded.`)