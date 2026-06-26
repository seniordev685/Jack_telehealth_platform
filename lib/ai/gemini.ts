/**
 * Gemini AI Utility
 * SOAP note generation and session summaries via Google Gemini 1.5 Flash
 */

import { GoogleGenerativeAI } from '@google/generative-ai'

function getGemini() {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured')
  }
  return new GoogleGenerativeAI(apiKey).getGenerativeModel({ model: 'gemini-2.5-flash' })
}

export interface SOAPNote {
  subjective: string
  objective: string
  assessment: string
  plan: string
}

export interface SessionSummary {
  clinical: string // for provider — clinical language
  patient: string // for patient — plain language
}

/** Optional session context to enrich AI prompts with participant details. */
export interface SessionContext {
  therapistName: string
  therapistCredentials: string | null
  therapistSpecialties: string[]
  clientFirstName: string
  sessionDate: string
  sessionDuration: number
}

function buildContextPreamble(context: SessionContext): string {
  const parts: string[] = ['SESSION CONTEXT:']

  let therapistLine = `- Therapist: ${context.therapistName}`
  if (context.therapistCredentials) therapistLine += `, ${context.therapistCredentials}`
  if (context.therapistSpecialties.length > 0) {
    therapistLine += ` (Specialties: ${context.therapistSpecialties.join(', ')})`
  }
  parts.push(therapistLine)

  parts.push(`- Client: ${context.clientFirstName}`)

  const date = new Date(context.sessionDate).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
  parts.push(`- Date: ${date}, Duration: ${context.sessionDuration} minutes`)
  parts.push('')
  parts.push('Note: Speaker labels in the transcript use "Therapist" and "Client".')
  parts.push('')

  return parts.join('\n')
}

/**
 * Generate a SOAP note draft from a session transcript.
 * Provider always reviews and signs before it becomes part of the record.
 */
export async function generateSOAPNote(
  transcript: string,
  context?: SessionContext
): Promise<SOAPNote> {
  const model = getGemini()

  const contextBlock = context ? buildContextPreamble(context) : ''

  const prompt = `You are a clinical documentation assistant helping a licensed therapist draft a SOAP note.

Based on the following therapy session transcript, generate a structured SOAP note draft.

Guidelines:
- Subjective: Patient's reported symptoms, concerns, mood, and experiences in their own words
- Objective: Observable behaviors, affect, appearance, and any measurable data mentioned
- Assessment: Clinical impression, progress toward treatment goals, diagnostic considerations
- Plan: Recommended interventions, homework, next session focus, referrals if mentioned

Keep each section concise (2-4 sentences). Use clinical but readable language.
This is a DRAFT for the therapist to review — do not fabricate details not present in the transcript.

${contextBlock}TRANSCRIPT:
${transcript}

Respond with JSON only in this exact format:
{
  "subjective": "...",
  "objective": "...",
  "assessment": "...",
  "plan": "..."
}`

  const result = await model.generateContent(prompt)
  const text = result.response.text().trim()

  // Strip markdown code fences if present
  const json = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim()

  const parsed = JSON.parse(json) as SOAPNote

  if (!parsed.subjective || !parsed.objective || !parsed.assessment || !parsed.plan) {
    throw new Error('Gemini returned incomplete SOAP note')
  }

  return parsed
}

/**
 * Generate session summaries from a transcript.
 * Returns two versions: clinical (for provider) and plain language (for patient).
 */
export async function generateSessionSummary(
  transcript: string,
  context?: SessionContext
): Promise<SessionSummary> {
  const model = getGemini()

  const contextBlock = context ? buildContextPreamble(context) : ''

  const prompt = `You are a clinical documentation assistant for a teletherapy platform.

Based on the following therapy session transcript, generate two summaries:

1. Clinical summary (for the therapist's records) — use clinical language, mention key themes, patient affect, progress, and next steps. 3-5 sentences.

2. Patient summary (for the patient's portal) — warm, plain language, no clinical jargon. Highlight what was discussed and any agreed-upon actions. 2-3 sentences.

Do not fabricate details not in the transcript.

${contextBlock}TRANSCRIPT:
${transcript}

Respond with JSON only in this exact format:
{
  "clinical": "...",
  "patient": "..."
}`

  const result = await model.generateContent(prompt)
  const text = result.response.text().trim()

  const json = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim()

  const parsed = JSON.parse(json) as SessionSummary

  if (!parsed.clinical || !parsed.patient) {
    throw new Error('Gemini returned incomplete session summary')
  }

  return parsed
}

/**
 * Assess session transcript for risk flags.
 * Returns flags array — empty means no flags detected.
 */
export interface RiskFlag {
  category: 'suicidality' | 'self_harm' | 'harm_to_others' | 'substance_use' | 'crisis'
  severity: 'low' | 'medium' | 'high'
  note: string
}

export async function assessRisk(
  transcript: string,
  context?: SessionContext
): Promise<RiskFlag[]> {
  const model = getGemini()

  const contextBlock = context ? buildContextPreamble(context) : ''

  const prompt = `You are a clinical risk assessment assistant for a licensed therapist.

Review the following therapy session transcript for any risk indicators that the therapist should be aware of.

Risk categories to check:
- suicidality: any mention of suicidal ideation, plans, or intent
- self_harm: non-suicidal self-injury or urges
- harm_to_others: thoughts or plans to harm others
- substance_use: problematic alcohol or drug use mentioned
- crisis: acute psychiatric crisis, psychosis, or immediate danger

Only flag what is clearly present in the transcript. If there are no risk indicators, return an empty array.
Do not fabricate or over-interpret.

${contextBlock}TRANSCRIPT:
${transcript}

Respond with JSON only — an array of risk flags:
[
  {
    "category": "suicidality",
    "severity": "high",
    "note": "Brief description of what was said"
  }
]

If no risks, return: []`

  const result = await model.generateContent(prompt)
  const text = result.response.text().trim()

  const json = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim()

  const parsed = JSON.parse(json) as RiskFlag[]

  if (!Array.isArray(parsed)) {
    throw new Error('Gemini returned invalid risk assessment format')
  }

  return parsed
}
