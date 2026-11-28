import { supabase } from './supabase'

export type TattvaAIAction = 'discover_topics' | 'generate_article' | 'answer_reader'

export type TattvaAISource = {
  title: string
  url: string
}

export type TattvaAIResponse = {
  action: TattvaAIAction
  result: string
  sources: TattvaAISource[]
  status: 'draft_only' | 'completed'
  model: string
}

export async function runTattvaAI(
  action: TattvaAIAction,
  input: Record<string, unknown> = {},
): Promise<TattvaAIResponse> {
  if (!supabase) {
    throw new Error('TATTVA is not connected to Supabase yet.')
  }

  const { data, error } = await supabase.functions.invoke('tattva-ai', {
    body: { action, input },
  })

  if (error) {
    // Supabase FunctionsHttpError may carry the server's JSON response.
    const context = (error as { context?: Response }).context
    if (context) {
      try {
        const payload = await context.clone().json() as { error?: string }
        if (payload.error) throw new Error(payload.error)
      } catch (readError) {
        if (readError instanceof Error && readError.message !== 'Unexpected end of JSON input') {
          throw readError
        }
      }
    }
    throw new Error(error.message || 'TATTVA AI request failed.')
  }

  if (data?.error) throw new Error(String(data.error))
  return data as TattvaAIResponse
}
