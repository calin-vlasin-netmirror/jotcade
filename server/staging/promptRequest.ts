import {PreviewError} from '../openai'
import {isWorldBase} from '../openaiWorld'

// The site and private service accept different envelopes. Each caller must
// check the additional keys before reserving a request.
export async function readPromptBody(req: Request, privateBinding = false, review=false): Promise<Record<string, unknown> & { prompt: string }> {
  if (req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new PreviewError(415, 'Send a JSON prompt.')
  }
  const reader = req.body?.getReader()
  if (!reader) throw new PreviewError(400, 'A prompt is required.')
  // The larger envelope applies only to Creative. Saved project files and
  // chat history arrive on the private service binding, never from Studio.
  const bytes = new Uint8Array((privateBinding ? 288 : review ? 136 : 16) * 1024)
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    if (size + value.length > bytes.length) {
      await reader.cancel()
      throw new PreviewError(413, 'This request is too large.')
    }
    bytes.set(value, size)
    size += value.length
  }
  let data: unknown
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
  } catch {
    if (size > 4096) throw new PreviewError(413, 'This request is too large.')
    throw new PreviewError(400, 'Send a valid JSON prompt.')
  }
  const creative=review||!!data && typeof data==='object' && 'dimension' in data && data.dimension==='creative' && 'chat' in data
  const hasBrief=privateBinding&&data&&typeof data==='object'&&'designBrief' in data&&
    typeof data.designBrief==='string'&&data.designBrief.length<=900
  if (!creative && size > (privateBinding?hasBrief?29:25:4)*1024) throw new PreviewError(413,'This request is too large.')
  if (!creative && size > 4096 && !(data && typeof data === 'object' &&
    ((privateBinding && ('chat' in data || 'npc' in data)) || (size <= 20 * 1024 && 'base' in data && isWorldBase(data.base))))) {
    throw new PreviewError(413, 'This request is too large.')
  }
  const maxPrompt=creative?2400:500
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      !('prompt' in data) || typeof data.prompt !== 'string' || !data.prompt.trim() || data.prompt.length > maxPrompt) {
    throw new PreviewError(400, 'Enter a game idea of 1 to '+maxPrompt+' characters.')
  }
  return { ...data, prompt: data.prompt.trim() }
}

export function validFrame(s:unknown):s is string{
  return typeof s==='string'&&s.length>100&&s.length<=128*1024&&/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(s)
}
