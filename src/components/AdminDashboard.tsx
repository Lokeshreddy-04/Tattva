import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { ArrowLeft, FileUp, Pencil, Plus, RefreshCw, Save, Send, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import AdminAIStudio from './AdminAIStudio'

type ArticleStatus = 'draft' | 'review' | 'published'
type EditionSlot = 'morning' | 'evening' | null
type Article = {
  edition_slot?: EditionSlot
  slug: string
  title: string
  author_name: string
  category: string
  excerpt: string
  hero_image: string
  content: string
  sources: { label: string; url: string }[]
  status: ArticleStatus
  updated_at: string
}
type Draft = Omit<Article, 'updated_at'>
const emptyDraft: Draft = { slug: '', title: '', author_name: 'TATTVA Editorial', category: 'History', excerpt: '', hero_image: '', content: '', sources: [], status: 'draft' }
const categories = ['History', 'Indian History', 'World History', 'Geography', 'Science', 'Biology', 'Culture', 'Society', 'Governance', 'Humanities', 'Technology', 'World']

function makeSlug(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}



function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++ }
    else if (char === '"') quoted = !quoted
    else if (char === ',' && !quoted) { row.push(cell); cell = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(cell); if (row.some(value => value.trim())) rows.push(row)
      row = []; cell = ''
    } else cell += char
  }
  row.push(cell); if (row.some(value => value.trim())) rows.push(row)
  if (rows.length < 2) throw new Error('The CSV needs a header row and at least one article.')
  const headers = rows[0].map(value => value.trim().toLowerCase())
  const required = ['title', 'category', 'excerpt', 'content']
  const missing = required.filter(key => !headers.includes(key))
  if (missing.length) throw new Error('Missing required CSV columns: ' + missing.join(', '))
  return rows.slice(1).map(values => Object.fromEntries(headers.map((header, index) => [header, (values[index] || '').trim()])))
}

export default function AdminDashboard({ onBack }: { onBack: () => void }) {
  const [articles, setArticles] = useState<Article[]>([])
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [editing, setEditing] = useState(false)
  const [originalSlug, setOriginalSlug] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [imageUploading, setImageUploading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const load = async () => {
    if (!supabase) return
    setBusy(true); setError('')
    const { data, error: loadError } = await supabase.from('articles').select('*').order('updated_at', { ascending: false })
    if (loadError) setError(loadError.message)
    else setArticles((data || []) as Article[])
    setBusy(false)
  }
  useEffect(() => { void load() }, [])
  const counts = useMemo(() => ({ all: articles.length, draft: articles.filter(a => a.status === 'draft').length, review: articles.filter(a => a.status === 'review').length, published: articles.filter(a => a.status === 'published').length }), [articles])
  const visible = filter === 'all' ? articles : articles.filter(a => a.status === filter)
  const allVisibleSelected = visible.length > 0 && visible.every(article => selectedSlugs.includes(article.slug))
  const toggleSelected = (slug: string, checked: boolean) => setSelectedSlugs(current => checked ? [...new Set([...current, slug])] : current.filter(item => item !== slug))
  const toggleSelectAll = (checked: boolean) => setSelectedSlugs(current => checked ? [...new Set([...current, ...visible.map(article => article.slug)])] : current.filter(slug => !visible.some(article => article.slug === slug)))
  const startNew = () => { setDraft(emptyDraft); setOriginalSlug(null); setEditing(true); setMessage(''); setError('') }
  const edit = (article: Article) => { setDraft({ slug: article.slug, title: article.title, author_name: article.author_name || 'TATTVA Editorial', category: article.category, excerpt: article.excerpt, hero_image: article.hero_image || '', content: article.content, sources: article.sources || [], status: article.status }); setOriginalSlug(article.slug); setEditing(true); setMessage(''); setError('') }
  const uploadHeroImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !supabase) return
    if (!file.type.startsWith('image/')) { setError('Choose an image file (JPG, PNG, WebP or GIF).'); return }
    if (file.size > 5 * 1024 * 1024) { setError('Image must be 5 MB or smaller.'); return }
    setImageUploading(true); setError(''); setMessage('')
    try {
      const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
      const safeSlug = makeSlug(draft.slug || draft.title || 'article') || 'article'
      const path = safeSlug + '/' + Date.now() + '.' + extension
      const { error: uploadError } = await supabase.storage.from('article-images').upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type })
      if (uploadError) throw uploadError
      const { data } = supabase.storage.from('article-images').getPublicUrl(path)
      setDraft(v => ({ ...v, hero_image: data.publicUrl }))
      setMessage('Image uploaded successfully. Save the article to apply it.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Image upload failed. Check the article-images storage bucket and its policies.')
    } finally { setImageUploading(false) }
  }
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase) return
    const slug = draft.slug ? makeSlug(draft.slug) : makeSlug(draft.title)
    if (!slug || !draft.title.trim() || !draft.excerpt.trim() || !draft.content.trim()) { setError('Add a title, slug, excerpt and article content.'); return }
    setBusy(true); setError(''); setMessage('')
    const payload = { ...draft, slug, title: draft.title.trim(), author_name: draft.author_name.trim() || 'TATTVA Editorial', excerpt: draft.excerpt.trim(), author_id: (await supabase.auth.getUser()).data.user?.id || null, published_at: draft.status === 'published' ? new Date().toISOString() : null, updated_at: new Date().toISOString() }
    const saveQuery = originalSlug
      ? supabase.from('articles').update(payload).eq('slug', originalSlug)
      : supabase.from('articles').insert(payload)
    const { error: saveError } = await saveQuery
    setBusy(false)
    if (saveError) { setError(saveError.message); return }
    setMessage('Article saved.'); setEditing(false); await load()
  }
  const setEdition = async (article: Article, slot: Exclude<EditionSlot, null>) => {
    if (!supabase || article.status !== 'published') return
    setBusy(true); setError(''); setMessage('')
    const nextSlot: EditionSlot = article.edition_slot === slot ? null : slot
    if (nextSlot) {
      const { error: clearError } = await supabase.from('articles').update({ edition_slot: null }).eq('edition_slot', slot)
      if (clearError) { setBusy(false); setError('Could not update the edition: ' + clearError.message); return }
    }
    const { error: updateError } = await supabase.from('articles').update({ edition_slot: nextSlot }).eq('slug', article.slug)
    setBusy(false)
    if (updateError) { setError('Could not update the edition: ' + updateError.message); await load(); return }
    setMessage(nextSlot ? '“' + article.title + '” is now the ' + slot + ' edition pick.' : 'Automatic ' + slot + ' edition selection restored.')
    await load()
  }
  const publish = async (article: Article) => {
    if (!supabase || article.status === 'published') return
    if (!window.confirm('Publish this article now? It will become visible to everyone in Discover.')) return
    setBusy(true); setError(''); setMessage('')
    const now = new Date().toISOString()
    const { error: publishError } = await supabase.from('articles').update({
      status: 'published',
      published_at: now,
      updated_at: now,
    }).eq('slug', article.slug)
    setBusy(false)
    if (publishError) { setError('Could not publish article: ' + publishError.message); return }
    setMessage('“' + article.title + '” is now published and visible in Discover.')
    await load()
  }
  const remove = async (slug: string) => {
    if (!supabase || !window.confirm('Delete this article permanently?')) return
    const { error: deleteError } = await supabase.from('articles').delete().eq('slug', slug)
    if (deleteError) setError(deleteError.message); else { setMessage('Article deleted.'); await load() }
  }
  const deleteSelected = async () => {
    if (!supabase || selectedSlugs.length === 0) return
    const count = selectedSlugs.length
    if (!window.confirm(`Delete ${count} selected article${count === 1 ? '' : 's'} permanently? This cannot be undone.`)) return
    setBusy(true); setError(''); setMessage('')
    const { error: deleteError } = await supabase.from('articles').delete().in('slug', selectedSlugs)
    setBusy(false)
    if (deleteError) { setError('Could not delete selected articles: ' + deleteError.message); return }
    setSelectedSlugs([])
    setMessage(`${count} article${count === 1 ? '' : 's'} deleted.`)
    await load()
  }
  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file || !supabase) return
    setBusy(true); setError(''); setMessage('Reading CSV…')
    try {
      const records = parseCsv(await file.text())
      const payload = records.map((row, index) => {
        const title = row.title || ''
        const slug = makeSlug(row.slug || title)
        if (!slug || !row.category || !row.excerpt || !row.content) throw new Error('Row ' + (index + 2) + ' is missing title, category, excerpt or content.')
        const sources = row.sources
          ? row.sources.split('|').map(url => url.trim()).filter(Boolean).map(url => ({ label: url, url }))
          : []
        return { slug, title, category: row.category, excerpt: row.excerpt, hero_image: row.hero_image || '', content: row.content, sources, status: 'draft', author_id: null, published_at: null }
      })
      const { error: importError } = await supabase.from('articles').upsert(payload, { onConflict: 'slug' })
      if (importError) throw importError
      setMessage(payload.length + ' articles imported as drafts. Provided cover image URLs have been added; articles without a hero_image will use TATTVA’s category image.')
      await load()
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not import this CSV.') }
    finally { setBusy(false); event.target.value = '' }
  }
  return <main className="admin-page">
    <div className="admin-top"><button className="back-link" onClick={onBack}><ArrowLeft size={15}/> Back to TATTVA</button><span className="section-kicker">TATTVA EDITORIAL WORKSPACE</span></div>
    <div className="admin-heading"><div><span className="section-kicker">CONTENT MANAGEMENT</span><h1>Article library.</h1><p>Write, review and publish knowledge worth sharing.</p></div><button className="primary-btn" onClick={startNew}><Plus size={16}/> New article</button></div>
    <AdminAIStudio onDraftReady={generated => { setOriginalSlug(null); setDraft({ slug: '', title: generated.title, author_name: 'TATTVA Editorial', category: generated.category, excerpt: generated.excerpt, hero_image: '', content: generated.content, sources: generated.sources, status: 'draft' }); setEditing(true); setMessage('AI draft loaded into the editor. Verify every claim and source before saving.'); setError('') }} />
    <div className="admin-stats">{(['all','draft','review','published'] as const).map(key=><button key={key} className={filter===key?'admin-stat active':'admin-stat'} onClick={()=>{setFilter(key);setSelectedSlugs([])}}><b>{counts[key]}</b><span>{key==='all'?'All articles':key}</span></button>)}</div>
    {message && <p className="admin-message">{message}</p>}{error && <p className="auth-error">{error}</p>}
    {editing && <form className="admin-editor" onSubmit={save}>
      <div className="admin-editor-heading"><h2>{originalSlug ? 'Edit article' : 'Create an article'}</h2><button type="button" className="admin-text-button" onClick={()=>setEditing(false)}>Cancel</button></div>
      <label>Article title<input required value={draft.title} onChange={e=>setDraft(v=>({...v,title:e.target.value,slug:v.slug || makeSlug(e.target.value)}))} placeholder="A clear, engaging headline"/></label>
      <label>Editor name<input value={draft.author_name} onChange={e=>setDraft(v=>({...v,author_name:e.target.value}))} placeholder="Editor display name"/></label>
      <div className="admin-form-grid"><label>URL slug<input value={draft.slug} onChange={e=>setDraft(v=>({...v,slug:makeSlug(e.target.value)}))} placeholder="article-url-slug"/></label><label>Category<select value={draft.category} onChange={e=>setDraft(v=>({...v,category:e.target.value}))}>{categories.map(c=><option key={c}>{c}</option>)}</select></label></div>
      <label>Short description<textarea required rows={2} value={draft.excerpt} onChange={e=>setDraft(v=>({...v,excerpt:e.target.value}))} placeholder="What will readers learn?"/></label>
      <label>Article cover image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={uploadHeroImage} disabled={imageUploading || busy}/></label>
      <p className="admin-muted">{imageUploading ? 'Uploading image…' : 'Upload JPG, PNG, WebP or GIF (maximum 5 MB). If no image is uploaded, TATTVA will use its category image.'}</p>
      {draft.hero_image.trim() && <div className="admin-image-preview"><span className="section-kicker">IMAGE PREVIEW</span><img src={draft.hero_image} alt="Article hero preview"/><button type="button" className="admin-text-button" onClick={()=>setDraft(v=>({...v,hero_image:''}))}>Remove image</button></div>}
      <label>Article content<textarea required rows={14} value={draft.content} onChange={e=>setDraft(v=>({...v,content:e.target.value}))} placeholder="Write the full article here. Separate paragraphs with a blank line."/></label>
      <label>Source URLs (one per line)<textarea rows={3} value={draft.sources.map(s=>s.url).join('\n')} onChange={e=>setDraft(v=>({...v,sources:e.target.value.split('\n').map(url=>url.trim()).filter(Boolean).map(url=>({label:url,url}))}))} placeholder="https://reliable-source.example/article"/></label>
      <div className="admin-form-grid"><label>Publishing status<select value={draft.status} onChange={e=>setDraft(v=>({...v,status:e.target.value as ArticleStatus}))}><option value="draft">Draft</option><option value="review">Ready for review</option><option value="published">Published</option></select></label><div className="admin-form-actions"><button className="primary-btn" disabled={busy}><Save size={15}/>{busy?'Saving…':'Save article'}</button></div></div>
    </form>}
    <section className="admin-list-section"><div className="admin-list-heading"><div><span className="section-kicker">YOUR CONTENT</span><h2>{filter==='all'?'All articles':filter+' articles'}</h2></div><div className="admin-tools"><label className="admin-select-all"><input type="checkbox" checked={allVisibleSelected} onChange={e=>toggleSelectAll(e.target.checked)} disabled={busy || visible.length===0}/> <span>Select all</span></label>{selectedSlugs.length>0 && <button className="admin-delete-selected" onClick={()=>void deleteSelected()} disabled={busy}><Trash2 size={14}/> Delete selected ({selectedSlugs.length})</button>}<input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={importFile}/><button className="outline-btn" onClick={()=>fileRef.current?.click()} disabled={busy}><FileUp size={15}/> Bulk import CSV</button><button className="admin-refresh" onClick={()=>void load()} disabled={busy} aria-label="Refresh articles"><RefreshCw size={16}/></button></div></div>
      {busy && <p className="admin-muted">Working…</p>}
      {!busy && visible.length===0 && <div className="admin-empty"><p>No articles here yet.</p><button className="mini-link" onClick={startNew}>Create your first article <Plus size={14}/></button></div>}
      <div className="admin-article-list">{visible.map(article=><article className="admin-article-row" key={article.slug}><label className="admin-select-checkbox"><input type="checkbox" checked={selectedSlugs.includes(article.slug)} onChange={e=>toggleSelected(article.slug,e.target.checked)} aria-label={'Select '+article.title} disabled={busy}/></label><div className="admin-article-copy"><span className="story-meta">{article.category} · {article.status.toUpperCase()}{article.edition_slot ? ' · '+article.edition_slot.toUpperCase()+' EDITION' : ''}</span><h3>{article.title}</h3><p>{article.excerpt}</p></div><div className="admin-row-actions"><button onClick={()=>edit(article)} aria-label={'Edit '+article.title} title="Edit article"><Pencil size={16}/></button>{article.status !== 'published' && <button className="admin-publish-btn" onClick={()=>void publish(article)} disabled={busy} aria-label={'Publish '+article.title} title="Publish article"><Send size={14}/><span>Publish</span></button>}{article.status === 'published' && <><button className={article.edition_slot==='morning'?'admin-edition-btn active':'admin-edition-btn'} onClick={()=>void setEdition(article,'morning')} disabled={busy} title="Select as Morning Edition">☀ <span>Morning</span></button><button className={article.edition_slot==='evening'?'admin-edition-btn active':'admin-edition-btn'} onClick={()=>void setEdition(article,'evening')} disabled={busy} title="Select as Evening Edition">☾ <span>Evening</span></button></>}<button onClick={()=>void remove(article.slug)} aria-label={'Delete '+article.title} title="Delete article"><Trash2 size={16}/></button></div></article>)}</div>
    </section>
    <div className="admin-import-note"><b>Bulk CSV format</b><p>Required columns: <code>title, category, excerpt, content</code>. Optional columns: <code>slug, hero_image, sources</code>. Add a direct image URL in <code>hero_image</code> to display a cover image; leave it blank to use TATTVA’s category image. Separate multiple source URLs with a vertical bar (|). Wrap CSV fields containing commas or line breaks in double quotes. Every imported article starts as a draft.</p><a href="/tattva-articles-template.csv" download>Download CSV template</a></div>
  </main>
}
