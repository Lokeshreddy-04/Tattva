import { useState } from 'react'
import { Lightbulb, Sparkles, WandSparkles } from 'lucide-react'
import { runTattvaAI } from '../lib/tattvaAI'

type Source = { label: string; url: string }
type GeneratedDraft = { title: string; category: string; excerpt: string; content: string; sources: Source[] }

function section(text: string, heading: string, next: string[]) {
  const start = text.search(new RegExp('^' + heading + '\\s*$', 'im'))
  if (start < 0) return ''
  const after = text.slice(start).replace(new RegExp('^' + heading + '\\s*\\n?', 'i'), '')
  const endPattern = next.map(value => value.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')).join('|')
  const end = endPattern ? after.search(new RegExp('^(' + endPattern + ')\\s*$', 'im')) : -1
  return (end >= 0 ? after.slice(0, end) : after).trim()
}

export default function AdminAIStudio({ onDraftReady }: { onDraftReady: (draft: GeneratedDraft) => void }) {
  const [topic, setTopic] = useState('')
  const [category, setCategory] = useState('Science')
  const [busy, setBusy] = useState(false)
  const [ideas, setIdeas] = useState('')
  const [generated, setGenerated] = useState('')
  const [sources, setSources] = useState<Source[]>([])
  const [error, setError] = useState('')

  const discover = async () => {
    setBusy(true); setError(''); setIdeas('')
    try {
      const result = await runTattvaAI('discover_topics', { category })
      setIdeas(result.result)
      setSources(result.sources || [])
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not discover topics.') }
    finally { setBusy(false) }
  }

  const generate = async () => {
    if (topic.trim().length < 4) { setError('Enter a topic with at least four characters.'); return }
    setBusy(true); setError(''); setGenerated(''); setSources([])
    try {
      const result = await runTattvaAI('generate_article', { topic: topic.trim(), category })
      setGenerated(result.result)
      setSources(result.sources || [])
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not generate article.') }
    finally { setBusy(false) }
  }

  const useDraft = () => {
    const title = section(generated, 'TITLE', ['EXCERPT', 'ARTICLE']) || topic.trim()
    const excerpt = section(generated, 'EXCERPT', ['ARTICLE', 'KEY TAKEAWAYS', 'FACTS TO VERIFY', 'SOURCES'])
    const article = section(generated, 'ARTICLE', ['KEY TAKEAWAYS', 'FACTS TO VERIFY', 'SOURCES']) || generated
    const urls = sources.map(source => ({ label: source.title, url: source.url }))
    onDraftReady({ title: title.replace(/^#+\\s*/, '').replace(/^["']|["']$/g, ''), category, excerpt: excerpt.replace(/^#+\\s*/, ''), content: article, sources: urls })
  }

  return <section className="admin-ai-studio">
    <div className="admin-ai-heading"><span className="ai-icon"><Sparkles size={18}/></span><div><span className="section-kicker">TATTVA INTELLIGENCE</span><h2>AI editorial studio</h2><p>Discover ideas and prepare researched drafts. Nothing is published automatically.</p></div></div>
    <div className="admin-ai-controls"><label>Editorial category<select value={category} onChange={event => setCategory(event.target.value)}>{['History','Indian History','Geography','Science','Biology','Culture','Society','Governance','Humanities','Technology','World'].map(value => <option key={value}>{value}</option>)}</select></label><button type="button" className="outline-btn" disabled={busy} onClick={discover}><Lightbulb size={15}/>{busy ? 'Working…' : 'Discover topics'}</button></div>
    <div className="admin-ai-controls"><label>Article topic<input value={topic} onChange={event => setTopic(event.target.value)} placeholder="Enter a topic to research and write…"/></label><button type="button" className="primary-btn" disabled={busy} onClick={generate}><WandSparkles size={15}/>{busy ? 'Researching…' : 'Generate draft'}</button></div>
    {error && <p className="auth-error">{error}</p>}
    {ideas && <div className="admin-ai-result"><b>Suggested article ideas</b><pre>{ideas}</pre>{sources.length > 0 && <div className="admin-ai-sources"><b>Research links</b>{sources.map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.title}</a>)}</div>}</div>}
    {generated && <div className="admin-ai-result"><b>Generated article draft</b><pre>{generated}</pre>{sources.length > 0 && <div className="admin-ai-sources"><b>Research links</b>{sources.map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.title}</a>)}</div>}<button type="button" className="primary-btn" onClick={useDraft}>Open in article editor</button></div>}
  </section>
}
