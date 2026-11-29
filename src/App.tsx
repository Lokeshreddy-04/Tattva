import { useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { runTattvaAI, type TattvaAISource } from './lib/tattvaAI'
import AuthModal from './components/AuthModal'
import AdminDashboard from './components/AdminDashboard'
import { ArrowRight, ArrowUpRight, Bookmark, BookOpen, Check, Clock3, Menu, Moon, Search, Send, Sparkles, Sun, UserRound, X } from 'lucide-react'

type Story = { id:number|string; category:string; title:string; excerpt:string; time:string; image:string; tag?:string }
type ChatMessage = { role:'user'|'assistant'; content:string; sources?:TattvaAISource[] }
const stories: Story[] = [
  {id:1,category:'HISTORY',title:'The cities that planned for a future 4,500 years ago',excerpt:'Inside the remarkable urban imagination of the Indus Valley Civilization — and the questions it still leaves us.',time:'5 min read',image:'https://upload.wikimedia.org/wikipedia/commons/b/b9/Excavated_ruins_of_Mohenjo-daro.jpg',tag:'TODAY’S FEATURE'},
  {id:2,category:'GEOGRAPHY',title:'How the Himalayas are still rising',excerpt:'The extraordinary collision beneath our feet that continues to shape a continent.',time:'4 min read',image:'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=900&q=85'},
  {id:3,category:'BIOLOGY',title:'The secret life happening inside a single cell',excerpt:'A microscopic world of messages, energy and astonishing coordination.',time:'6 min read',image:'https://images.unsplash.com/photo-1530210124550-912dc1381cb8?auto=format&fit=crop&w=900&q=85'},
  {id:4,category:'CULTURE',title:'Why stories are one of humanity’s oldest technologies',excerpt:'Long before libraries, stories carried memory, identity and knowledge across generations.',time:'5 min read',image:'https://images.unsplash.com/photo-1519682337058-a94d519337bc?auto=format&fit=crop&w=900&q=85'},
]
const categoryImage = (category: string) => {
  const value = category.toLowerCase()
  if (value.includes('history')) return 'https://images.unsplash.com/photo-1569025690938-a00729c9e1f9?auto=format&fit=crop&w=1200&q=85'
  if (value.includes('geography')) return 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=85'
  if (value.includes('biology') || value.includes('science')) return 'https://images.unsplash.com/photo-1530210124550-912dc1381cb8?auto=format&fit=crop&w=1200&q=85'
  if (value.includes('culture') || value.includes('humanities') || value.includes('society')) return 'https://images.unsplash.com/photo-1519682337058-a94d519337bc?auto=format&fit=crop&w=1200&q=85'
  if (value.includes('politics') || value.includes('governance')) return 'https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?auto=format&fit=crop&w=1200&q=85'
  return 'https://images.unsplash.com/photo-1519682337058-a94d519337bc?auto=format&fit=crop&w=1200&q=85'
}
const categories = ['All topics','History','Geography','Biology','Science','Politics','Culture','World']
const questions = ['Why did the Indus Valley cities decline?','How does the human brain form memories?','What makes the monsoon so important to India?']
const todayLabel = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date()).toUpperCase()
const editionLabel = new Date().getHours() >= 16 ? 'EVENING' : 'MORNING'
const articleSections = [
  { heading: 'A city beside the Indus', paragraphs: ['Mohenjo-daro was one of the major urban centres of the Indus civilization. Its remains lie in the Indus valley in present-day Sindh, Pakistan. The city flourished during the third millennium BCE, and its scale and careful layout offer a rare view into urban life thousands of years ago.', 'The site was brought to wider archaeological attention in 1922. Excavations revealed a substantial settlement with public and residential spaces, streets, wells and carefully made brick structures.'] },
  { heading: 'Planning written into the streets', paragraphs: ['One of the clearest features of Mohenjo-daro is the order of its street plan. In the lower town, streets intersect at right angles and buildings follow a highly organised layout. UNESCO describes this as evidence of early town planning.', 'Water management was part of that urban design. Archaeologists have documented wells, bathing areas, soak pits and an elaborate drainage system. These remains show that sanitation and the movement of water mattered in the everyday organisation of the city.'] },
  { heading: 'What the ruins can — and cannot — tell us', paragraphs: ['The buildings and objects uncovered at the site provide evidence about the inhabitants’ civic, economic, social and cultural life. But the evidence is incomplete: UNESCO notes that only about one third of the 240-hectare property had been excavated in its assessment. Much of the city therefore remains below the ground.', 'The Indus script has not been conclusively deciphered. That means many questions about political authority, language and belief remain open. A responsible account separates what the material record demonstrates from interpretations that are still debated.'] },
  { heading: 'A heritage site under pressure', paragraphs: ['Mohenjo-daro was inscribed on the UNESCO World Heritage List in 1980. Its brick structures face conservation challenges, including salt action associated with a rising water table, as well as exposure to rain and heat. Protecting the site is an ongoing task, not a finished achievement.'] }
]
function App() {
  const [active,setActive] = useState('All topics')
  const [saved,setSaved] = useState<(number|string)[]>([])
  const [query,setQuery] = useState('')
  const [ask,setAsk] = useState('')
  const [answerBusy,setAnswerBusy] = useState(false)
  const [chatMessages,setChatMessages] = useState<ChatMessage[]>([])
  const [mobileMenu,setMobileMenu] = useState(false)
  const [dark,setDark] = useState(false)
  const [showAll,setShowAll] = useState(false)
  const [selectedStory,setSelectedStory] = useState<Story | null>(null)
  const [readingProgress,setReadingProgress] = useState(0)
  const [session,setSession] = useState<Session | null>(null)
  const [authOpen,setAuthOpen] = useState(false)
  const [isAdmin,setIsAdmin] = useState(false)
  const [adminView,setAdminView] = useState(window.location.hash === '#admin')
  const [publishedArticles,setPublishedArticles] = useState<Story[]>([])
  const [selectedArticle,setSelectedArticle] = useState<{content:string;sources:{label:string;url:string}[]}|null>(null)
  const allStories = useMemo(()=>[...publishedArticles,...stories],[publishedArticles])
  const filtered = useMemo(()=>allStories.filter(s=>(active==='All topics'||s.category.toLowerCase()===active.toLowerCase()) && (s.title+' '+s.excerpt).toLowerCase().includes(query.toLowerCase())),[active,query])
  useEffect(()=>{
    if(!supabase)return
    supabase.auth.getSession().then(({data})=>setSession(data.session))
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>setSession(next))
    return()=>subscription.unsubscribe()
  },[])
  useEffect(()=>{
    if(!supabase||!session?.user){setIsAdmin(false);return}
    supabase.from('profiles').select('role').eq('id',session.user.id).maybeSingle().then(({data})=>setIsAdmin(data?.role==='admin'))
  },[session?.user.id])
  useEffect(()=>{
    if(!supabase)return
    supabase.from('articles').select('slug,title,category,excerpt,hero_image').eq('status','published').order('published_at',{ascending:false}).then(({data,error})=>{
      if(error||!data)return
      setPublishedArticles(data.map((a)=>({id:a.slug,category:a.category.toUpperCase(),title:a.title,excerpt:a.excerpt,time:'5 min read',image:a.hero_image?.trim()||categoryImage(a.category),tag:a.slug})))
    })
  },[])
  useEffect(()=>{
    if(!supabase||!session?.user)return
    supabase.from('bookmarks').select('story_id').eq('user_id',session.user.id).then(({data,error})=>{
      if(!error&&data)setSaved(data.map(row=>/^\d+$/.test(row.story_id)?Number(row.story_id):row.story_id))
    })
  },[session?.user.id])
  const toggleSave=async(id:number|string)=>{
    if(!session){setAuthOpen(true);return}
    if(!supabase)return
    const story=allStories.find(s=>s.id===id);if(!story)return
    const exists=saved.includes(id)
    setSaved(v=>exists?v.filter(x=>x!==id):[...v,id])
    const result=exists
      ? await supabase.from('bookmarks').delete().eq('user_id',session.user.id).eq('story_id',String(id))
      : await supabase.from('bookmarks').insert({user_id:session.user.id,story_id:String(id),article_title:story.title,article_category:story.category,article_excerpt:story.excerpt,article_image:story.image})
    if(result.error){
      setSaved(v=>exists?[...v,id]:v.filter(x=>x!==id))
      window.alert(`Could not ${exists?'remove':'save'} bookmark: ${result.error.message}`)
    }
  }
  const openArticle=async(story:Story)=>{setSelectedStory(story);setSelectedArticle(null);setReadingProgress(0);window.scrollTo({top:0,behavior:'smooth'});if(story.tag&&supabase){const {data}=await supabase.from('articles').select('content,sources').eq('slug',story.tag).eq('status','published').maybeSingle();if(data)setSelectedArticle({content:data.content,sources:Array.isArray(data.sources)?data.sources:[]})}}
  const closeArticle=()=>{setSelectedStory(null);setSelectedArticle(null);window.scrollTo({top:0,behavior:'smooth'})}
  useEffect(()=>{if(!selectedStory)return;const update=()=>{const max=document.documentElement.scrollHeight-window.innerHeight;setReadingProgress(max>0?Math.min(100,Math.round(window.scrollY/max*100)):100)};update();window.addEventListener('scroll',update,{passive:true});return()=>window.removeEventListener('scroll',update)},[selectedStory])
  const shareArticle=async()=>{if(!selectedStory)return;const data={title:selectedStory.title,text:selectedStory.excerpt,url:window.location.href};if(navigator.share){try{await navigator.share(data)}catch{}}else if(navigator.clipboard){await navigator.clipboard.writeText(window.location.href);window.alert('Article link copied.')}}
  const explore=async(q:string)=>{
    const question=q.trim()
    if(!question||answerBusy)return
    setAsk(question)
    if(!session){setChatMessages(current=>[...current,{role:'assistant',content:'Please sign in to use the source-backed knowledge assistant.'}]);setAuthOpen(true);return}
    const previousMessages=chatMessages.slice(-8).map(({role,content})=>({role,content:content.slice(-1200)}))
    setChatMessages(current=>[...current,{role:'user',content:question}])
    setAnswerBusy(true)
    try{
      let context=''
      if(supabase){
        const {data}=await supabase.from('articles').select('title,excerpt,content,sources').eq('status','published').limit(30)
        const terms=question.toLowerCase().split(/\W+/).filter(word=>word.length>3)
        const ranked=(data||[]).map(article=>({article,score:terms.reduce((score,term)=>score+((article.title+' '+article.excerpt+' '+article.content).toLowerCase().includes(term)?1:0),0)})).filter(item=>item.score>0).sort((a,b)=>b.score-a.score).slice(0,3)
        context=ranked.map(({article})=>'TITLE: '+article.title+'\nEXCERPT: '+article.excerpt+'\nCONTENT: '+String(article.content||'').slice(0,5000)+'\nSOURCES: '+JSON.stringify(article.sources||[])).join('\n\n')
      }
      const result=await runTattvaAI('answer_reader',{question,context,history:previousMessages})
      setChatMessages(current=>[...current,{role:'assistant',content:result.result,sources:result.sources||[]}])
    }catch(error){setChatMessages(current=>[...current,{role:'assistant',content:error instanceof Error?error.message:'The knowledge assistant is temporarily unavailable.'}])}
    finally{setAnswerBusy(false)}
  }
  return <div className={dark?'app dark':'app'}>
    <header className="topbar"><a className="brand" href="#"><span className="brand-mark">t.</span><span>TATTVA</span></a><nav className={mobileMenu?'nav open':'nav'}><a href="#today" onClick={()=>setMobileMenu(false)}>Today</a><a href="#discover" onClick={()=>setMobileMenu(false)}>Discover</a><a href="#explore" onClick={()=>setMobileMenu(false)}>Explore with AI</a><a href="#library" onClick={()=>setMobileMenu(false)}>My Library</a><a href="#about" onClick={()=>setMobileMenu(false)}>About</a>{isAdmin&&<a href="#admin" onClick={()=>{setMobileMenu(false);setAdminView(true);window.location.hash='admin'}}>Admin</a>}</nav><div className="top-actions"><button className="icon-btn" aria-label="Toggle theme" onClick={()=>setDark(!dark)}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button><button className="sign-in account-trigger" onClick={()=>setAuthOpen(true)}>{session?session.user.email:"Sign in"} <UserRound size={15}/></button><button className="icon-btn mobile-toggle" aria-label="Toggle menu" onClick={()=>setMobileMenu(!mobileMenu)}>{mobileMenu?<X/>:<Menu/>}</button></div></header>
    {adminView && isAdmin ? <AdminDashboard onBack={()=>{setAdminView(false);window.location.hash='today'}}/> : selectedStory ? <>
      <div className="reading-progress-track"><div className="reading-progress-fill" style={{width:readingProgress+'%'}}/></div>
      <main className="article-page">
        <button className="back-link" onClick={closeArticle}><ArrowRight size={15}/> Back to TATTVA</button>
        <div className="article-heading"><div className="story-meta">{selectedStory.category} <span>·</span> {selectedStory.time} <span>·</span> EDITORIAL EDITION</div><h1>{selectedStory.title}</h1><p className="article-deck">{selectedStory.excerpt}</p><div className="article-byline"><span className="byline-mark">t.</span><span><b>TATTVA Editorial</b><small>Research-led knowledge, thoughtfully told</small></span><span className="byline-spacer"/><button className={saved.includes(selectedStory.id)?'article-action active':'article-action'} onClick={()=>toggleSave(selectedStory.id)}><Bookmark size={16} fill={saved.includes(selectedStory.id)?'currentColor':'none'}/>{saved.includes(selectedStory.id)?'Saved':'Save'}</button><button className="article-action" onClick={shareArticle}><ArrowUpRight size={16}/>Share</button></div></div>
        <figure className="article-hero-image"><img src={selectedStory.image} alt={selectedStory.title} onError={e=>{e.currentTarget.onerror=null;e.currentTarget.src=categoryImage(selectedStory.category)}}/><figcaption>Illustrative image for this article. Add a credited source image in the editorial workspace when available.</figcaption></figure>
        <div className="article-layout"><aside className="article-aside"><span className="section-kicker">IN THIS STORY</span><a href="#article-city">The city</a><a href="#article-plan">Urban planning</a><a href="#article-evidence">The evidence</a><a href="#article-preservation">Preservation</a><div className="reading-time"><Clock3 size={15}/> 5 minute read</div></aside><article className="article-content"><p className="article-lead">{selectedStory.id===1?'What can a city built thousands of years ago teach us about how people organise everyday life? At Mohenjo-daro, the answer is written into streets, bricks, wells and drains.':selectedStory.excerpt}</p>{selectedStory.id===1 ? <>{articleSections.map((section,i)=><section id={['article-city','article-plan','article-evidence','article-preservation'][i]} key={section.heading}><h2>{section.heading}</h2>{section.paragraphs.map(p=><p key={p}>{p}</p>)}</section>)}<div className="article-takeaway"><span className="section-kicker">THE IDEA TO TAKE WITH YOU</span><p>Mohenjo-daro is not only a collection of ancient buildings. It is physical evidence of a community that planned streets, water access and sanitation as connected parts of urban life.</p></div><section className="sources-section"><h2>Sources & further reading</h2><p>This article is based on institutional heritage documentation. Links open the original sources.</p><a href="https://whc.unesco.org/en/list/138/" target="_blank" rel="noreferrer">UNESCO World Heritage Centre — Archaeological Ruins at Moenjodaro <ArrowUpRight size={14}/></a><a href="https://doam.gov.pk/public/world-heritage-sites/20" target="_blank" rel="noreferrer">Department of Archaeology and Museums, Government of Pakistan — Mohenjo Daro <ArrowUpRight size={14}/></a><p className="source-note">Editorial note: the Indus script remains undeciphered; claims about specific rulers, language or religious practices should be treated cautiously where the evidence is inconclusive.</p></section></> : selectedArticle ? <><section><h2>Explore the story</h2>{selectedArticle.content.split(/\n\s*\n/).filter((p:string)=>p.trim()).map((paragraph:string,index:number)=><p key={index}>{paragraph}</p>)}</section>{selectedArticle.sources.length>0&&<section className="sources-section"><h2>Sources & further reading</h2>{selectedArticle.sources.map((source,index)=><a key={index} href={source.url} target="_blank" rel="noreferrer">{source.label||source.url} <ArrowUpRight size={14}/></a>)}</section>}</> : <div className="article-takeaway"><span className="section-kicker">EDITORIAL STATUS</span><p>This topic is in the TATTVA reading catalogue. Its fully researched article, source review and references are being prepared for publication. We will not present an unfinished summary as a verified article.</p></div>}<div className="article-end"><span>YOU’VE REACHED THE END</span><button className="story-link" onClick={closeArticle}>Back to today’s edition <ArrowRight size={16}/></button></div></article></div>
      </main>
    </> : <>
    <main>
      <section className="hero" id="today"><div className="hero-copy"><div className="eyebrow"><span className="eyebrow-line"/> YOUR DAILY DOSE OF DISCOVERY</div><h1>Curiosity is a<br/><em>way of life.</em></h1><p className="hero-sub">A little knowledge every day. Big ideas, human stories and the fascinating details that make our world worth understanding.</p><div className="hero-cta"><a className="primary-btn" href="#edition">Explore today’s edition <ArrowRight size={17}/></a><span className="read-note"><Clock3 size={15}/> Just 5 minutes, twice a day</span></div><div className="hero-meta"><span>{editionLabel === 'EVENING' ? <Moon size={15}/> : <Sun size={15}/>} {editionLabel} EDITION</span><span className="meta-dot"/> {todayLabel}</div></div><div className="hero-art"><img src={stories[0].image} alt="Excavated archaeological ruins at Mohenjo-daro" /><div className="image-caption"><span>01 / THE HUMAN STORY</span><span>MOHENJO-DARO · C. 2600 BCE</span><a href="https://commons.wikimedia.org/wiki/File:Excavated_ruins_of_Mohenjo-daro.jpg" target="_blank" rel="noreferrer">PHOTO: NIKESH CHAWLA · CC BY-SA 4.0</a></div><div className="floating-note"><span className="note-icon"><BookOpen size={17}/></span><span><b>Knowledge, thoughtfully told.</b><small>One idea can open a world.</small></span></div></div></section>
      <section className="edition-strip" id="edition"><div><span className="section-kicker">THE DAILY EDITION</span><h2>Today, in perspective.</h2></div><div className="edition-right"><span className="edition-pill">{editionLabel === 'EVENING' ? <Moon size={14}/> : <Sun size={14}/>} {editionLabel}</span><span className="edition-copy">A fresh perspective, ready when you are.</span><a href="#discover" className="text-link">Start reading <ArrowUpRight size={16}/></a></div></section>
      <section className="feature-grid"><article className="lead-story"><div className="lead-image"><img src={stories[0].image} alt="Excavated archaeological ruins at Mohenjo-daro"/><span className="image-label">FEATURED STORY</span></div><div className="story-body"><div className="story-meta">{stories[0].category} <span>·</span> {stories[0].time}</div><h2>{stories[0].title}</h2><p>{stories[0].excerpt}</p><button className="story-link" onClick={()=>openArticle(stories[0])}>Read the story <ArrowRight size={16}/></button></div></article><aside className="side-stories"><div className="side-heading"><span className="section-kicker">ALSO WORTH KNOWING</span><a href="#discover">View all <ArrowUpRight size={14}/></a></div>{allStories.slice(1,3).map(s=><article className="side-story" key={s.id}><img src={s.image} alt={s.title} onError={e=>{e.currentTarget.onerror=null;e.currentTarget.src=categoryImage(s.category)}}/><div><div className="story-meta">{s.category} · {s.time}</div><h3>{s.title}</h3><button className="mini-link" onClick={()=>openArticle(s)}>Explore <ArrowRight size={14}/></button></div></article>)}<div className="quote-card"><span>“</span><p>The more that you read, the more things you will know. The more that you learn, the more places you’ll go.</p><small>— DR. SEUSS</small></div></aside></section>
      <section className="discover-section" id="discover"><div className="section-heading"><div><span className="section-kicker">FOLLOW YOUR CURIOSITY</span><h2>There’s always more to discover.</h2></div><div className="search-box"><Search size={17}/><input aria-label="Search stories" placeholder="Find something fascinating…" value={query} onChange={e=>setQuery(e.target.value)}/></div></div><div className="category-row">{categories.map(c=><button key={c} className={active===c?'category active':'category'} onClick={()=>setActive(c)}>{c}</button>)}</div><div className="story-cards">{(showAll?filtered:filtered.slice(0,3)).map(s=><article className="story-card" key={s.id}><div className="card-image"><img src={s.image} alt=""/><button className={saved.includes(s.id)?'save-btn saved':'save-btn'} aria-label="Save story" onClick={()=>toggleSave(s.id)}><Bookmark size={17} fill={saved.includes(s.id)?'currentColor':'none'}/></button></div><div className="card-content"><div className="story-meta">{s.category} <span>·</span> {s.time}</div><h3>{s.title}</h3><p>{s.excerpt}</p><button className="mini-link" onClick={()=>openArticle(s)}>Discover more <ArrowRight size={14}/></button></div></article>)}</div>{filtered.length===0&&<p className="empty">No stories match that search yet. Try another topic.</p>}<button className="outline-btn" onClick={()=>setShowAll(!showAll)}>{showAll?'Show less':'Explore all stories'} <ArrowRight size={15}/></button></section>
      <section className="explore-panel" id="explore"><div className="explore-intro"><div className="ai-icon"><Sparkles size={21}/></div><span className="section-kicker">THE TATTVA EXPLORER</span><h2>One question can<br/><em>open a universe.</em></h2><p>Wonder about something? Follow the thread. Explore ideas, connect the dots and go beyond the five-minute read.</p><div className="trust-note"><Check size={15}/> Designed for source-backed learning</div></div><div className="explore-chat"><div className="chat-top"><span className="status-dot"/> YOUR KNOWLEDGE COMPANION <span className="chat-beta">PREVIEW</span><button type="button" className="chat-clear" onClick={()=>setChatMessages([])} disabled={answerBusy}>Clear chat</button></div><div className="chat-content"><div className="assistant-message"><span className="assistant-avatar"><Sparkles size={16}/></span><p>Hello, curious mind. What would you like to understand today? Follow-up questions use the context of this conversation.</p></div><div className="suggestions">{questions.map(q=><button key={q} onClick={()=>explore(q)} disabled={answerBusy}>{q}<ArrowUpRight size={14}/></button>)}</div>{chatMessages.map((message,index)=><div className={message.role==='user'?'user-message':'answer-message'} key={index}>{message.role==='user'?<b>{message.content}</b>:<><div className="answer-prose">{message.content.split('\n').map((line,lineIndex)=>{const trimmed=line.trim();if(!trimmed)return <div className="answer-line-space" key={lineIndex}/>;if(/^#{1,3}\s/.test(trimmed))return <h4 key={lineIndex}>{trimmed.replace(/^#{1,3}\s/,'')}</h4>;if(/^[-*]\s/.test(trimmed))return <p className="answer-bullet" key={lineIndex}>• {trimmed.slice(2)}</p>;if(/^\d+[.)]\s/.test(trimmed))return <p className="answer-bullet" key={lineIndex}>{trimmed}</p>;return <p key={lineIndex}>{trimmed}</p>})}</div>{message.sources&&message.sources.length>0?<div className="answer-sources"><b>Sources & further reading</b>{message.sources.map(source=><a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.title}<ArrowUpRight size={13}/></a>)}</div>:<p className="source-disclaimer">No external source links were returned for this answer. Verify important details against trusted references.</p>}</>}</div>)}{answerBusy&&<div className="answer-message loading-message"><p><span className="typing-dot"/> Thinking through your question…</p></div>}</div><form className="chat-input" onSubmit={e=>{e.preventDefault();if(ask.trim())explore(ask.trim())}}><input value={ask} onChange={e=>setAsk(e.target.value)} placeholder="Ask anything you’re curious about…"/><button aria-label="Send question" disabled={answerBusy}><Send size={17}/></button></form></div></section>
      <section className="library-section" id="library"><div className="library-strip"><div className="library-icon"><Bookmark size={20}/></div><div><span className="section-kicker">YOUR PERSONAL COLLECTION</span><b>My Library</b><p>{session ? "Signed in as " + session.user.email + ". Your saved stories sync to your account." : "Sign in to keep your saved stories across devices."}</p></div><span className="saved-count">{saved.length} saved</span></div><div className="library-heading"><h2>Saved stories</h2><span>{saved.length} {saved.length===1?'article':'articles'}</span></div>{!session?<div className="library-empty"><p>Sign in to view and sync your personal reading library.</p><button className="primary-btn" onClick={()=>setAuthOpen(true)}>Sign in <ArrowRight size={15}/></button></div>:saved.length===0?<div className="library-empty"><p>Your library is waiting. Save an article to find it here.</p></div>:<div className="library-list">{allStories.filter(story=>saved.includes(story.id)).map(story=><article className="library-item" key={story.id}><img src={story.image} alt={story.title} onError={e=>{e.currentTarget.onerror=null;e.currentTarget.src=categoryImage(story.category)}}/><div className="library-item-copy"><div className="story-meta">{story.category} · {story.time}</div><h3>{story.title}</h3><p>{story.excerpt}</p><button className="mini-link" onClick={()=>openArticle(story)}>Read article <ArrowRight size={14}/></button></div><button className="library-remove" onClick={()=>toggleSave(story.id)} aria-label="Remove saved story"><X size={17}/></button></article>)}</div>}</section>
    </main>

    </>}
    {authOpen&&<AuthModal session={session} onClose={()=>setAuthOpen(false)} onSession={setSession}/>}
    <footer id="about"><a className="brand" href="#"><span className="brand-mark">t.</span><span>TATTVA</span></a><p>Discover the essence of everything.</p><span className="footer-copy">A thoughtful little corner of the internet. © 2026 TATTVA</span></footer>
  </div>
}
export default App