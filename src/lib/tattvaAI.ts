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
  followUps?: string[]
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
    // Read the Functions error response when available. Do not assume
    // context is a native Response or that it implements clone().
    const context = (error as { context?: unknown }).context
    let serverMessage: string | undefined

    if (
      context &&
      typeof context === 'object' &&
      'json' in context &&
      typeof context.json === 'function'
    ) {
      const payload = await (context as { json: () => Promise<unknown> })
        .json()
        .catch(() => null)

      if (payload && typeof payload === 'object' && 'error' in payload) {
        const message = (payload as { error?: unknown }).error
        if (typeof message === 'string' && message.trim()) {
          serverMessage = message
        }
      }
    }

    throw new Error(serverMessage || error.message || 'TATTVA AI request failed.')
  }

  if (data?.error) throw new Error(String(data.error))
  return data as TattvaAIResponse
}
