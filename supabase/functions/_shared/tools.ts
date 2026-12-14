  // The five tools Gemini may call. Each has:
  //  - a declaration (name, description, JSON-schema parameters) sent to Gemini,
  //  - a zod schema that re-validates Gemini's arguments before use,
  //  - an executor that calls the Day 1 SQL function AS THE USER (RLS applies).
  // There is no free-form SQL anywhere: Gemini can only pick a tool and fill typed arguments.
import { z } from 'npm:zod@4'
import type { GoogleGenAI } from 'npm:@google/genai@3'
import type { Db } from './auth.ts'
import { requireEnv } from './env.ts'

const SKILLS = ['self-control', 'empathy', 'focus', 'teamwork', 'resilience'] as const
const classSchema = z.string().trim().regex(/^[0-9][A-Za-z]$/, 'class looks like 4B')
const codeSchema = z.string().trim().regex(/^[0-9][A-Za-z]-[0-9]{2}$/, 'student code looks like 4B-07')

export const toolDeclarations = [
  {
    name: 'list_my_classes',
    description: 'List the classes the current user can see, with grade, school and number of students.',
    parametersJsonSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_class_summary',
    description:
      'Average score per skill for one class over the last N weeks, with the trend (recent half of the period minus the earlier half).',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        class: { type: 'string', description: 'Class name, e.g. "4B"' },
        period_weeks: { type: 'integer', minimum: 1, maximum: 12, description: 'Number of weeks, default 4' },
      },
      required: ['class'],
    },
  },
  {
    name: 'get_student_progress',
    description: "One student's scores over time, oldest first, with the change from the previous score in each skill.",
    parametersJsonSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Student code, e.g. "4B-07"' },
        skill: { type: 'string', enum: [...SKILLS], description: 'Optional: one skill only' },
        weeks: { type: 'integer', minimum: 1, maximum: 52, description: 'Number of weeks, default 8' },
      },
      required: ['code'],
    },
  },
  {
    name: 'flag_students',
    description:
      'Students in a class whose average in one skill over the last N weeks (default 2) is BELOW a threshold (default 2.5). Use for "who needs support".',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        class: { type: 'string', description: 'Class name, e.g. "4B"' },
        skill: { type: 'string', enum: [...SKILLS] },
        threshold: { type: 'number', minimum: 1, maximum: 5, description: 'Default 2.5' },
        recent_weeks: { type: 'integer', minimum: 1, maximum: 12, description: 'Default 2' },
      },
      required: ['class', 'skill'],
    },
  },
  {
    name: 'search_strategies',
    description: 'Find classroom strategy notes for a need, e.g. "help a child focus". Returns up to 3 notes with titles.',
    parametersJsonSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'What the teacher needs help with, in English' } },
      required: ['query'],
    },
  },
]

const argSchemas = {
  list_my_classes: z.object({}).passthrough(),
  get_class_summary: z.object({ class: classSchema, period_weeks: z.number().int().min(1).max(12).default(4) }),
  get_student_progress: z.object({
    code: codeSchema,
    skill: z.enum(SKILLS).optional(),
    weeks: z.number().int().min(1).max(52).default(8),
  }),
  flag_students: z.object({
    class: classSchema,
    skill: z.enum(SKILLS),
    threshold: z.number().min(1).max(5).default(2.5),
    recent_weeks: z.number().int().min(1).max(12).default(2),
  }),
  search_strategies: z.object({ query: z.string().trim().min(2).max(300) }),
}

export type ToolName = keyof typeof argSchemas

export interface ToolContext {
  db: Db // the USER's client
  ai: GoogleGenAI
}

/** What every tool returns to Gemini. `found: false` is the honest "nothing you can see". */
export interface ToolResult {
  found: boolean
  rows?: unknown[]
  message?: string
  error?: string
}

const NO_DATA = 'No data found that you have access to for this request.'

async function rpc(db: Db, fn: string, params: Record<string, unknown>): Promise<ToolResult> {
  const { data, error } = await db.rpc(fn, params)
  if (error) throw new Error(`${fn}: ${error.message}`)
  const rows = (data ?? []) as unknown[]
  return rows.length ? { found: true, rows } : { found: false, message: NO_DATA }
}

export async function embed(ai: GoogleGenAI, text: string): Promise<number[]> {
  const res = await ai.models.embedContent({
    model: requireEnv('GEMINI_EMBED_MODEL'),
    contents: text,
    config: { outputDimensionality: 768 },
  })
  const values = res.embeddings?.[0]?.values
  if (!values?.length) throw new Error('Embedding returned no values')
  // Reduced-size embeddings are not unit length; normalise so cosine distance is meaningful.
  const norm = Math.sqrt(values.reduce((s, v) => s + v * v, 0)) || 1
  return values.map((v) => v / norm)
}

/** Validate Gemini's arguments, then run the tool as the user. Never throws for bad arguments. */
export async function runTool(name: string, rawArgs: unknown, ctx: ToolContext): Promise<ToolResult> {
  if (!(name in argSchemas)) return { found: false, error: `Unknown tool ${name}` }
  const parsed = argSchemas[name as ToolName].safeParse(rawArgs ?? {})
  if (!parsed.success) {
    return { found: false, error: `Invalid arguments: ${parsed.error.issues.map((i) => i.message).join('; ')}` }
  }
  const a = parsed.data as Record<string, never>

  switch (name as ToolName) {
    case 'list_my_classes':
      return rpc(ctx.db, 'list_my_classes', {})
    case 'get_class_summary':
      return rpc(ctx.db, 'class_summary', { p_class: String(a.class).toUpperCase(), p_weeks: a.period_weeks })
    case 'get_student_progress':
      return rpc(ctx.db, 'student_progress', {
        p_code: String(a.code).toUpperCase(),
        p_skill: a.skill ?? null,
        p_weeks: a.weeks,
      })
    case 'flag_students':
      return rpc(ctx.db, 'flag_students', {
        p_class: String(a.class).toUpperCase(),
        p_skill: a.skill,
        p_threshold: a.threshold,
        p_recent_weeks: a.recent_weeks,
      })
    case 'search_strategies': {
      const vector = await embed(ctx.ai, String(a.query))
      return rpc(ctx.db, 'match_doc_chunks', { query_embedding: JSON.stringify(vector), match_count: 3 })
    }
  }
}