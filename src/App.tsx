import { useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { runTattvaAI, type TattvaAISource } from './lib/tattvaAI'
import AuthModal from './components/AuthModal'
import AdminDashboard from './components/AdminDashboard'
import ScrollFeed, { starterFacts, type FeedItem } from './components/ScrollFeed'
import KnowledgeDiscovery from './components/KnowledgeDiscovery'
import { ArrowRight, ArrowUpRight, Bookmark, Heart, Clock3, Compass, Download, Home, Info, Menu, Moon, Search, Send, ShieldCheck, SlidersHorizontal, ScrollText, Network, Sparkles, Sun, UserRound, X } from 'lucide-react'

type Story = { id:number|string; category:string; title:string; excerpt:string; time:string; image:string; tag?:string; authorId?:string|null; authorName?:string; editionSlot?:'morning'|'evening'|null }
type ChatMessage = { role:'user'|'assistant'; content:string; sources?:TattvaAISource[]; followUps?:string[] }
type ReadingRecord = { story:Story; progress:number; lastReadAt:number }
const READING_HISTORY_KEY = 'tattva:reading-history:v1'
const ACTIVE_READER_KEY = 'tattva:active-reader:v1'
function loadReadingHistory(): ReadingRecord[] {
  try {
    const raw=localStorage.getItem(READING_HISTORY_KEY)
    const parsed=raw?JSON.parse(raw):[]
    return Array.isArray(parsed)?parsed.filter(item=>item&&item.story&&typeof item.progress==='number').slice(0,20):[]
  } catch { return [] }
}
interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome:'accepted'|'dismissed'; platform:string }> }
const categoryImage = (category: string) => {
  const value = category.toLowerCase()
  if (value.includes('history')) return 'https://images.unsplash.com/photo-1569025690938-a00729c9e1f9?auto=format&fit=crop&w=1200&q=85'
  if (value.includes('geography')) return 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=85'
  if (value.includes('biology') || value.includes('science')) return 'https://images.unsplash.com/photo-1530210124550-912dc1381cb8?auto=format&fit=crop&w=1200&q=85'
  if (value.includes('culture') || value.includes('humanities') || value.includes('society')) return 'https://images.unsplash.com/photo-1519682337058-a94d519337bc?auto=format&fit=crop&w=1200&q=85'
  if (value.includes('politics') || value.includes('governance')) return 'https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?auto=format&fit=crop&w=1200&q=85'
  return 'https://images.unsplash.com/photo-1519682337058-a94d519337bc?auto=format&fit=crop&w=1200&q=85'
}
function makeSectionId(value: string) {
  return 'article-section-' + value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
function parseArticleSections(content: string) {
  const lines = content.split(/\r?\n/)
  const sections: { heading: string; paragraphs: string[] }[] = []
  let current: { heading: string; paragraphs: string[] } | null = null
  const flush = () => { if (current && current.paragraphs.length) sections.push(current) }
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    const markdownHeading = line.match(/^#{1,3}\s+(.+)$/)
    const boldHeading = line.match(/^\*\*(.{2,90})\*\*$/)
    const htmlHeading = line.match(/^<h[2-3][^>]*>(.*?)<\/h[2-3]>$/i)
    const heading = markdownHeading?.[1] || boldHeading?.[1] || htmlHeading?.[1]
    if (heading) {
      flush()
      current = { heading: heading.replace(/<[^>]+>/g, '').trim(), paragraphs: [] }
    } else {
      if (!current) current = { heading: 'Overview', paragraphs: [] }
      current.paragraphs.push(line.replace(/^[-*]\s+/, ''))
    }
  }
  flush()
  if (sections.length) return sections
  const paragraphs = content.split(/\n\s*\n/).map(part => part.trim()).filter(Boolean)
  return paragraphs.length ? [{ heading: 'Full story', paragraphs }] : []
}
const articleSections = [
  { heading: 'A city beside the Indus', paragraphs: ['Mohenjo-daro was one of the major urban centres of the Indus civilization. Its remains lie in the Indus valley in present-day Sindh, Pakistan. The city flourished during the third millennium BCE, and its scale and careful layout offer a rare view into urban life thousands of years ago.', 'The site was brought to wider archaeological attention in 1922. Excavations revealed a substantial settlement with public and residential spaces, streets, wells and carefully made brick structures.'] },
  { heading: 'Planning written into the streets', paragraphs: ['One of the clearest features of Mohenjo-daro is the order of its street plan. In the lower town, streets intersect at right angles and buildings follow a highly organised layout. UNESCO describes this as evidence of early town planning.', 'Water management was part of that urban design. Archaeologists have documented wells, bathing areas, soak pits and an elaborate drainage system. These remains show that sanitation and the movement of water mattered in the everyday organisation of the city.'] },
  { heading: 'What the ruins can — and cannot — tell us', paragraphs: ['The buildings and objects uncovered at the site provide evidence about the inhabitants’ civic, economic, social and cultural life. But the evidence is incomplete: UNESCO notes that only about one third of the 240-hectare property had been excavated in its assessment. Much of the city therefore remains below the ground.', 'The Indus script has not been conclusively deciphered. That means many questions about political authority, language and belief remain open. A responsible account separates what the material record demonstrates from interpretations that are still debated.'] },
  { heading: 'A heritage site under pressure', paragraphs: ['Mohenjo-daro was inscribed on the UNESCO World Heritage List in 1980. Its brick structures face conservation challenges, including salt action associated with a rising water table, as well as exposure to rain and heat. Protecting the site is an ongoing task, not a finished achievement.'] }
]
function App() {
  const [showSplash,setShowSplash] = useState(true)
  const [page,setPage] = useState<'home'|'discover'|'knowledge'|'scroll'|'library'>('home')
  const [welcomeOpen,setWelcomeOpen] = useState(false)
  const [aiOpen,setAiOpen] = useState(false)
  const [selectedCategories,setSelectedCategories] = useState<string[]>([])
  const [filterOpen,setFilterOpen] = useState(false)
  const [draftCategories,setDraftCategories] = useState<string[]>([])
  const [sortOrder,setSortOrder] = useState<'random'|'newest'|'oldest'|'az'>('random')
  const [draftSortOrder,setDraftSortOrder] = useState<'random'|'newest'|'oldest'|'az'>('random')
  const [saved,setSaved] = useState<(number|string)[]>([])
  const [liked,setLiked] = useState<(number|string)[]>([])
  const [likedScrollFacts,setLikedScrollFacts] = useState<FeedItem[]>([])
  const [scrollFactTarget,setScrollFactTarget] = useState<string|null>(null)
  const [query,setQuery] = useState('')
  const [discoverShuffleVersion,setDiscoverShuffleVersion] = useState(0)
  const [ask,setAsk] = useState('')
  const [answerBusy,setAnswerBusy] = useState(false)
  const [chatMessages,setChatMessages] = useState<ChatMessage[]>([])
  const [mobileMenu,setMobileMenu] = useState(false)
  const [installPrompt,setInstallPrompt] = useState<BeforeInstallPromptEvent|null>(()=>(window as Window & {__tattvaInstallPrompt?:BeforeInstallPromptEvent}).__tattvaInstallPrompt||null)
  const [isInstalled,setIsInstalled] = useState(()=>window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & {standalone?:boolean}).standalone===true)
  const [dark,setDark] = useState(false)
  const [selectedStory,setSelectedStory] = useState<Story | null>(null)
  const [readingProgress,setReadingProgress] = useState(0)
  const [hasScrolledArticle,setHasScrolledArticle] = useState(false)
  const [mobileNavHidden,setMobileNavHidden] = useState(false)
  const [readingHistory,setReadingHistory] = useState<ReadingRecord[]>(loadReadingHistory)
  const [resumeScrollY,setResumeScrollY] = useState<number|null>(null)
  const [session,setSession] = useState<Session | null>(null)
  const [authOpen,setAuthOpen] = useState(false)
  const [authInitialMode,setAuthInitialMode] = useState<'signin'|'signup'>('signin')
  const [isAdmin,setIsAdmin] = useState(false)
  const [adminView,setAdminView] = useState(window.location.hash === '#admin')
  const [publishedArticles,setPublishedArticles] = useState<Story[]>([])
  const [followedEditors,setFollowedEditors] = useState<string[]>([])
  const [articleReactions,setArticleReactions] = useState<Record<string,{reaction:string|null;count:number}>>({})
  const [selectedArticle,setSelectedArticle] = useState<{content:string;sources:{label:string;url:string}[]}|null>(null)
  const allStories = useMemo(()=>publishedArticles,[publishedArticles])
  const nextStory = useMemo(()=>{
    if(!selectedStory||!allStories.length)return null
    const currentIndex=allStories.findIndex(story=>String(story.id)===String(selectedStory.id))
    if(currentIndex<0)return allStories.find(story=>String(story.id)!==String(selectedStory.id))||null
    return allStories.slice(currentIndex+1).find(story=>String(story.id)!==String(selectedStory.id))||allStories.slice(0,currentIndex).find(story=>String(story.id)!==String(selectedStory.id))||null
  },[allStories,selectedStory])
  const estimatedReadMinutes = selectedArticle?.content
    ? Math.max(1,Math.ceil(selectedArticle.content.trim().split(/\s+/).filter(Boolean).length/220))
    : 5
  const readTimeLabel = estimatedReadMinutes+' min read'
  const relatedStories = useMemo(()=>{
    if(!selectedStory)return []
    const others=allStories.filter(story=>String(story.id)!==String(selectedStory.id))
    const sameCategory=others.filter(story=>story.category.toLowerCase()===selectedStory.category.toLowerCase())
    const remaining=others.filter(story=>story.category.toLowerCase()!==selectedStory.category.toLowerCase())
    return [...sameCategory,...remaining].slice(0,3)
  },[allStories,selectedStory])
  const recommendedStories = useMemo(()=>{
    if(!allStories.length)return []
    const categoryScores=new Map<string,number>()
    readingHistory.forEach((item,index)=>{
      const category=item.story.category.toLowerCase()
      const weight=(item.progress>=80?3:item.progress>0?2:1)+Math.max(0,5-index)*0.15
      categoryScores.set(category,(categoryScores.get(category)||0)+weight)
    })
    const readIds=new Set(readingHistory.map(item=>String(item.story.id)))
    return [...allStories].filter(story=>!readIds.has(String(story.id))).sort((a,b)=>{
      const scoreB=categoryScores.get(b.category.toLowerCase())||0
      const scoreA=categoryScores.get(a.category.toLowerCase())||0
      return scoreB-scoreA
    }).slice(0,4)
  },[allStories,readingHistory])
  const storySections = selectedStory ? (selectedStory.id === 1 ? articleSections : selectedArticle ? parseArticleSections(selectedArticle.content) : []) : []
  const categories = useMemo(()=>Array.from(new Set(allStories.map(story=>story.category))).sort((a,b)=>a.localeCompare(b)),[allStories])
  const shuffledDiscoverStories = useMemo(()=>{
    const shuffled=[...allStories]
    for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]]}
    return shuffled
  },[allStories,discoverShuffleVersion])
  const filtered = useMemo(()=>{
    const matches=shuffledDiscoverStories.filter(story=>(selectedCategories.length===0||selectedCategories.includes(story.category))&&(story.title+' '+story.excerpt+' '+story.category).toLowerCase().includes(query.toLowerCase()))
    if(sortOrder==='oldest')return [...matches].reverse()
    if(sortOrder==='az')return [...matches].sort((a,b)=>a.title.localeCompare(b.title))
    return matches
  },[shuffledDiscoverStories,selectedCategories,query,sortOrder])
  const openDiscover=()=>{setDiscoverShuffleVersion(version=>version+1);setPage('discover')}
  const openKnowledge=()=>{setAdminView(false);window.location.hash='today';setPage('knowledge');setSelectedStory(null);setSelectedArticle(null);setResumeScrollY(null);localStorage.removeItem(ACTIVE_READER_KEY);setMobileMenu(false);window.scrollTo({top:0,behavior:'smooth'})}
  const openFilters=()=>{setDraftCategories(selectedCategories);setDraftSortOrder(sortOrder);setFilterOpen(true)}
  const toggleDraftCategory=(category:string)=>setDraftCategories(current=>current.includes(category)?current.filter(item=>item!==category):[...current,category])
  const applyFilters=()=>{setSelectedCategories(draftCategories);setSortOrder(draftSortOrder);setFilterOpen(false)}
  const continueReading = readingHistory.find(item=>item.progress>0&&item.progress<100) || null
  const recentHistory = readingHistory.slice(0,5)
  const dailyEditions = useMemo(()=>{
    if(!publishedArticles.length)return {morning:null as Story|null,evening:null as Story|null}
    const dayNumber=Math.floor(Date.now()/86400000)
    const manualMorning=publishedArticles.find(story=>story.editionSlot==='morning')||null
    const manualEvening=publishedArticles.find(story=>story.editionSlot==='evening')||null
    const choose=(exclude:Story|null,offset:number)=>{
      const candidates=publishedArticles.filter(story=>story.id!==exclude?.id)
      if(!candidates.length)return exclude
      return candidates[(dayNumber*2+offset)%candidates.length]
    }
    const morning=manualMorning||choose(manualEvening,0)
    const evening=manualEvening||choose(morning,1)
    return {morning,evening}
  },[publishedArticles])
  useEffect(()=>{
    const splashTimer=window.setTimeout(()=>setShowSplash(false),2400)
    return()=>window.clearTimeout(splashTimer)
  },[])
  useEffect(()=>{
    const readInstallPrompt=()=>{
      const pending=(window as Window & {__tattvaInstallPrompt?:BeforeInstallPromptEvent}).__tattvaInstallPrompt
      if(pending)setInstallPrompt(pending)
    }
    const handleInstalled=()=>{
      setIsInstalled(true)
      setInstallPrompt(null)
      delete (window as Window & {__tattvaInstallPrompt?:BeforeInstallPromptEvent}).__tattvaInstallPrompt
    }
    window.addEventListener('tattva:installprompt',readInstallPrompt)
    window.addEventListener('appinstalled',handleInstalled)
    readInstallPrompt()
    return()=>{
      window.removeEventListener('tattva:installprompt',readInstallPrompt)
      window.removeEventListener('appinstalled',handleInstalled)
    }
  },[])
  const installTattva=async()=>{
    const installWindow=navigator as Navigator & {install?:()=>Promise<unknown>}
    const pending=installPrompt||(window as Window & {__tattvaInstallPrompt?:BeforeInstallPromptEvent}).__tattvaInstallPrompt

    // Prefer the standard Chromium prompt when it has been made available.
    if(pending){
      try{
        await pending.prompt()
        const choice=await pending.userChoice
        if(choice.outcome==='accepted')setIsInstalled(true)
      }catch(error){
        console.error('TATTVA installation prompt failed:',error)
      }finally{
        setInstallPrompt(null)
        delete (window as Window & {__tattvaInstallPrompt?:BeforeInstallPromptEvent}).__tattvaInstallPrompt
      }
      return
    }

    // Use the newer browser installation API where supported.
    if(typeof installWindow.install==='function'){
      try{
        await installWindow.install()
        setIsInstalled(true)
        return
      }catch(error){
        console.error('TATTVA native installation failed:',error)
      }
    }

    // A website cannot force-install itself. Give users the browser's
    // supported manual route when Chrome has not offered an install event.
    const isIOS=/iphone|ipad|ipod/i.test(navigator.userAgent)
    const instructions=isIOS
      ? 'To install TATTVA on iPhone or iPad:\\n1. Open this page in Safari.\\n2. Tap Share.\\n3. Choose Add to Home Screen.'
      : 'To install TATTVA:\\n1. Open Chrome’s three-dot menu.\\n2. Choose Cast, save and share (or More tools).\\n3. Choose Install page as app, if shown.\\n\\nIf that option is missing, Chrome has not yet made this site installable on this browser. Keep TATTVA open, then check again after Chrome has evaluated the site.'
    window.alert(instructions)
  }
  useEffect(()=>{
    if(!supabase)return
    supabase.auth.getSession().then(({data})=>setSession(data.session))
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>setSession(next))
    return()=>subscription.unsubscribe()
  },[])
  useEffect(()=>{
    const givenName=String(session?.user.user_metadata?.given_name||'').trim()
    if(session?.user&&!givenName)setAuthOpen(true)
  },[session?.user.id,session?.user.user_metadata?.given_name])
  useEffect(()=>{
    if(!supabase||!session?.user){setLikedScrollFacts([]);return}
    const client=supabase
    const userId=session.user.id
    let cancelled=false
    const loadLikedScrollFacts=async()=>{
      const {data:likeRows,error:likeError}=await client.from('scroll_likes').select('story_key').eq('user_id',userId)
      if(likeError||cancelled){if(likeError)console.warn('Could not load liked Scroll facts:',likeError.message);return}
      const keys=(likeRows||[]).map(row=>row.story_key as string)
      const editorial=starterFacts.filter(item=>keys.includes(item.key))
      const communityIds=keys.filter(key=>key.startsWith('fact:')).map(key=>key.slice(5))
      let community:FeedItem[]=[]
      if(communityIds.length){
        const {data:posts,error:postsError}=await client.from('scroll_posts').select('id,title,body,image_url,author_name,created_at').in('id',communityIds).eq('status','published')
        if(!postsError)community=(posts||[]).map(post=>({key:'fact:'+post.id,title:post.title,category:'COMMUNITY FACT',text:post.body,image:post.image_url||'',author:post.author_name||'TATTVA reader',date:post.created_at}))
      }
      if(!cancelled)setLikedScrollFacts([...editorial,...community])
    }
    void loadLikedScrollFacts()
    return()=>{cancelled=true}
  },[session?.user.id])
  useEffect(()=>{
    if(!supabase||!session?.user){setIsAdmin(false);return}
    const client=supabase
    const userId=session.user.id
    client.from('profiles').select('role').eq('id',userId).maybeSingle().then(({data})=>setIsAdmin(data?.role==='admin'))
  },[session?.user.id])
  useEffect(()=>{
    if(!supabase)return
    const client = supabase
    const loadPublished = async () => {
      const cacheKey='tattva:published-articles:v1'
      try{const cached=localStorage.getItem(cacheKey);if(cached){const parsed=JSON.parse(cached) as Story[];if(Array.isArray(parsed))setPublishedArticles(parsed)}}catch(error){console.warn('TATTVA offline article list could not be read:',error)}
      const {data,error} = await client.from('articles').select('slug,title,category,excerpt,hero_image,author_id,author_name,edition_slot').eq('status','published').order('published_at',{ascending:false})
      if(error){console.error('TATTVA published articles:',error.message);return}
      const stories=(data||[]).map(a=>({id:a.slug,category:a.category.toUpperCase(),title:a.title,excerpt:a.excerpt,time:'5 min read',image:a.hero_image?.trim()||categoryImage(a.category),tag:a.slug,authorId:a.author_id,authorName:a.author_name||'TATTVA Editorial',editionSlot:a.edition_slot||null}))
      setPublishedArticles(stories)
      try{localStorage.setItem(cacheKey,JSON.stringify(stories))}catch(error){console.warn('TATTVA could not save the offline article list:',error)}
    }
    void loadPublished()
  },[adminView])
  useEffect(()=>{
    if(!supabase||!session?.user){setFollowedEditors([]);setSaved([]);setLiked([]);return}
    const client=supabase
    const userId=session.user.id
    client.from('editor_follows').select('editor_id').eq('follower_id',userId).then(({data})=>setFollowedEditors((data||[]).map(row=>row.editor_id)))
    client.from('bookmarks').select('story_id').eq('user_id',userId).then(({data,error})=>{
      if(!error&&data)setSaved(data.map(row=>/^\d+$/.test(row.story_id)?Number(row.story_id):row.story_id))
    })
    client.from('article_likes').select('story_id').eq('user_id',userId).then(({data,error})=>{
      if(!error&&data)setLiked(data.map(row=>/^\d+$/.test(row.story_id)?Number(row.story_id):row.story_id))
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
  const toggleLike=async(id:number|string)=>{
    if(!session){setAuthOpen(true);return}
    if(!supabase){window.alert('Likes are temporarily unavailable. Please refresh TATTVA and try again.');return}
    const story=allStories.find(item=>String(item.id)===String(id)) || (selectedStory&&String(selectedStory.id)===String(id)?selectedStory:null)
    if(!story){window.alert('This article could not be found. Please refresh the page and try again.');return}
    const exists=liked.some(item=>String(item)===String(id))
    setLiked(current=>exists?current.filter(item=>String(item)!==String(id)):[...current,id])
    try{
      const result=exists
        ? await supabase.from('article_likes').delete().eq('user_id',session.user.id).eq('story_id',String(id))
        : await supabase.from('article_likes').insert({user_id:session.user.id,story_id:String(id),article_title:story.title,article_category:story.category,article_excerpt:story.excerpt,article_image:story.image})
      if(result.error)throw result.error
    }catch(error){
      setLiked(current=>exists?[...current,id]:current.filter(item=>String(item)!==String(id)))
      const message=error instanceof Error?error.message:String(error)
      console.error('TATTVA like operation failed:',error)
      window.alert(`Could not ${exists?'remove':'add'} like: ${message}`)
    }
  }
  const openArticle=async(story:Story,restorePosition?:number)=>{
    const previous=readingHistory.find(item=>String(item.story.id)===String(story.id))
    setSelectedStory(story);setSelectedArticle(null);setReadingProgress(previous?.progress||0);setHasScrolledArticle(false);setResumeScrollY(typeof restorePosition==='number'?restorePosition:null)
    try{localStorage.setItem(ACTIVE_READER_KEY,JSON.stringify({storyId:String(story.id),scrollY:restorePosition??0,updatedAt:Date.now()}))}catch(error){console.warn('TATTVA active reading position could not be saved:',error)}
    window.scrollTo({top:0,behavior:restorePosition===undefined?'smooth':'auto'})
    setReadingHistory(current=>{
      const next=[{story,progress:previous?.progress||0,lastReadAt:Date.now()},...current.filter(item=>String(item.story.id)!==String(story.id))].slice(0,20)
      try{localStorage.setItem(READING_HISTORY_KEY,JSON.stringify(next))}catch(error){console.warn('TATTVA reading history could not be saved:',error)}
      return next
    })
    if(story.tag&&supabase){
      const cachedKey='tattva:article:'+story.tag
      try{
        const [{data:article},{data:reactions}] = await Promise.all([
          supabase.from('articles').select('content,sources').eq('slug',story.tag).eq('status','published').maybeSingle(),
          supabase.from('article_reactions').select('reaction,user_id').eq('article_slug',story.tag)
        ])
        if(article){
          const savedArticle={content:article.content,sources:Array.isArray(article.sources)?article.sources:[]}
          setSelectedArticle(savedArticle)
          try{localStorage.setItem(cachedKey,JSON.stringify(savedArticle))}catch(error){console.warn('TATTVA could not save this article for offline reading:',error)}
        }else{
          const cached=localStorage.getItem(cachedKey)
          if(cached)setSelectedArticle(JSON.parse(cached))
        }
        const ownReaction=(reactions||[]).find(row=>row.user_id===session?.user.id)?.reaction||null
        setArticleReactions(v=>({...v,[story.tag!]:{reaction:ownReaction,count:(reactions||[]).length}}))
      }catch(error){
        console.warn('TATTVA article request failed; trying the saved offline copy:',error)
        try{const cached=localStorage.getItem(cachedKey);if(cached)setSelectedArticle(JSON.parse(cached))}catch(cacheError){console.warn('TATTVA offline article copy could not be opened:',cacheError)}
      }
    }
  }
  const closeArticle=()=>{setSelectedStory(null);setSelectedArticle(null);setHasScrolledArticle(false);setResumeScrollY(null);try{localStorage.removeItem(ACTIVE_READER_KEY)}catch{}window.scrollTo({top:0,behavior:'smooth'})}
  useEffect(()=>{
    if(!selectedStory)return
    let previousScrollY=window.scrollY
    const update=()=>{
      const currentScrollY=window.scrollY
      if(currentScrollY>previousScrollY+3)setMobileNavHidden(true)
      else if(currentScrollY<previousScrollY-3)setMobileNavHidden(false)
      previousScrollY=currentScrollY
      const max=document.documentElement.scrollHeight-window.innerHeight
      const nextProgress=max>0?Math.min(100,Math.round(window.scrollY/max*100)):100
      setReadingProgress(current=>current===nextProgress?current:nextProgress)
      try{localStorage.setItem(ACTIVE_READER_KEY,JSON.stringify({storyId:String(selectedStory.id),scrollY:Math.round(window.scrollY),updatedAt:Date.now()}))}catch(error){console.warn('TATTVA active reading position could not be saved:',error)}
      const heroImage=document.querySelector('.article-hero-image');const showSectionNav=heroImage?heroImage.getBoundingClientRect().bottom<=3:window.scrollY>90
      setHasScrolledArticle(current=>current===showSectionNav?current:showSectionNav)
      setReadingHistory(current=>{
        const existing=current.find(item=>String(item.story.id)===String(selectedStory.id))
        if(!existing||existing.progress===nextProgress)return current
        const next=current.map(item=>String(item.story.id)===String(selectedStory.id)?{...item,progress:nextProgress,lastReadAt:Date.now()}:item)
        try{localStorage.setItem(READING_HISTORY_KEY,JSON.stringify(next))}catch(error){console.warn('TATTVA reading progress could not be saved:',error)}
        return next
      })
    }
    update();window.addEventListener('scroll',update,{passive:true});return()=>window.removeEventListener('scroll',update)
  },[selectedStory])
  useEffect(()=>{
    if(selectedStory||page!=='home'||adminView)return
    let previousScrollY=window.scrollY
    const updateNavigation=()=>{
      const currentScrollY=window.scrollY
      if(currentScrollY>previousScrollY+3)setMobileNavHidden(true)
      else if(currentScrollY<previousScrollY-3)setMobileNavHidden(false)
      previousScrollY=currentScrollY
    }
    window.addEventListener('scroll',updateNavigation,{passive:true})
    return()=>window.removeEventListener('scroll',updateNavigation)
  },[selectedStory,page,adminView])
  useEffect(()=>{
    if(!selectedStory||resumeScrollY===null)return
    if(selectedStory.id!==1&&!selectedArticle)return
    const frame=requestAnimationFrame(()=>{
      window.scrollTo({top:resumeScrollY,behavior:'auto'})
      setResumeScrollY(null)
    })
    return()=>cancelAnimationFrame(frame)
  },[selectedArticle,selectedStory?.id,resumeScrollY])
  useEffect(()=>{
    if(!allStories.length||selectedStory)return
    try{
      const raw=localStorage.getItem(ACTIVE_READER_KEY)
      if(!raw)return
      const active=JSON.parse(raw) as {storyId?:string;scrollY?:number}
      const story=allStories.find(item=>String(item.id)===String(active.storyId))
      if(!story){localStorage.removeItem(ACTIVE_READER_KEY);return}
      void openArticle(story,typeof active.scrollY==='number'?active.scrollY:0)
    }catch(error){console.warn('TATTVA could not restore the previous article:',error)}
  },[allStories,selectedStory])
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
      const result=await runTattvaAI('answer_reader',{question,history:previousMessages})
      setChatMessages(current=>[...current,{role:'assistant',content:result.result,sources:result.sources||[],followUps:result.followUps||[]}])
    }catch(error){setChatMessages(current=>[...current,{role:'assistant',content:error instanceof Error?error.message:'The knowledge assistant is temporarily unavailable.'}])}
    finally{setAnswerBusy(false)}
  }
  return <div className={(dark?'app dark':'app')+(page==='scroll'&&!selectedStory&&!adminView?' scroll-immersive-mode':'')}>
    {showSplash&&<div className="tattva-splash" role="status" aria-label="TATTVA is loading"><div className="tattva-splash-content"><img className="tattva-splash-logo" src="/tattva-icon.svg" alt=""/><span className="tattva-splash-name">TATTVA</span><span className="tattva-splash-tagline">Beyond What You Know.</span><span className="tattva-splash-line"/></div></div>}
    <header className="topbar"><a className="brand" href="#"><span className="brand-mark">t.</span><span>TATTVA</span></a><nav className={mobileMenu?'nav open':'nav'} aria-label="Main navigation"><button type="button" className={page==='home'?'nav-icon-link active':'nav-icon-link'} aria-label="Home" title="Home" onClick={()=>{setAdminView(false);window.location.hash='today';setPage('home');setSelectedStory(null);setSelectedArticle(null);setResumeScrollY(null);localStorage.removeItem(ACTIVE_READER_KEY);setMobileMenu(false);window.scrollTo({top:0,behavior:'smooth'})}}><Home size={19}/></button><button type="button" className={page==='discover'?'nav-icon-link active':'nav-icon-link'} aria-label="Discover" title="Discover" onClick={()=>{setAdminView(false);window.location.hash='today';openDiscover();setSelectedStory(null);setSelectedArticle(null);setResumeScrollY(null);localStorage.removeItem(ACTIVE_READER_KEY);setMobileMenu(false);window.scrollTo({top:0,behavior:'smooth'})}}><Compass size={19}/></button><button type="button" className={page==='knowledge'?'nav-icon-link active':'nav-icon-link'} aria-label="Knowledge Discovery" title="Knowledge Discovery" onClick={openKnowledge}><Network size={19}/></button><button type="button" className={page==='scroll'?'nav-icon-link active':'nav-icon-link'} aria-label="Scroll" title="Scroll" onClick={()=>{setAdminView(false);window.location.hash='today';setPage('scroll');setSelectedStory(null);setSelectedArticle(null);setResumeScrollY(null);localStorage.removeItem(ACTIVE_READER_KEY);setMobileMenu(false);window.scrollTo({top:0,behavior:'smooth'})}}><ScrollText size={19}/></button><button type="button" className={page==='library'?'nav-icon-link active':'nav-icon-link'} aria-label="My Library" title="My Library" onClick={()=>{setAdminView(false);window.location.hash='today';setPage('library');setSelectedStory(null);setSelectedArticle(null);setResumeScrollY(null);localStorage.removeItem(ACTIVE_READER_KEY);setMobileMenu(false);window.scrollTo({top:0,behavior:'smooth'})}}><Bookmark size={19}/></button>{!isAdmin&&<button type="button" className="nav-icon-link" aria-label="About" title="About" onClick={()=>{setMobileMenu(false);document.getElementById('about')?.scrollIntoView({behavior:'smooth'})}}><Info size={19}/></button>}{isAdmin&&<button type="button" className="nav-icon-link" aria-label="Admin" title="Admin" onClick={()=>{setMobileMenu(false);setAdminView(true);window.location.hash='admin'}}><ShieldCheck size={19}/></button>}</nav><div className="top-actions"><button className="icon-btn" aria-label="Toggle theme" onClick={()=>setDark(!dark)}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button>{!isInstalled&&<button className="install-app-btn" onClick={installTattva} aria-label="Install TATTVA app" title="Install TATTVA"><Download size={15}/><span>Install</span></button>}<button className="sign-in account-trigger" onClick={()=>setAuthOpen(true)}>{session?(String(session.user.user_metadata?.given_name||'').trim()||'My account'):'Sign in'} <UserRound size={15}/></button><button className="icon-btn mobile-toggle" aria-label="Toggle menu" onClick={()=>setMobileMenu(!mobileMenu)}>{mobileMenu?<X/>:<Menu/>}</button></div></header>
    {!showSplash&&<nav className={mobileNavHidden?"mobile-bottom-nav is-hidden":"mobile-bottom-nav"} aria-label="Primary navigation">
      <button type="button" className={page==='home'&&!selectedStory?'nav-icon-link active':'nav-icon-link'} aria-label="Home" onClick={()=>{setAdminView(false);window.location.hash='today';setPage('home');setSelectedStory(null);setSelectedArticle(null);setResumeScrollY(null);localStorage.removeItem(ACTIVE_READER_KEY);window.scrollTo({top:0,behavior:'smooth'})}}><Home size={19}/></button>
      <button type="button" className={page==='discover'&&!selectedStory?'nav-icon-link active':'nav-icon-link'} aria-label="Discover" onClick={()=>{setAdminView(false);window.location.hash='today';openDiscover();setSelectedStory(null);setSelectedArticle(null);setResumeScrollY(null);localStorage.removeItem(ACTIVE_READER_KEY);window.scrollTo({top:0,behavior:'smooth'})}}><Compass size={19}/></button>
      <button type="button" className={page==='knowledge'&&!selectedStory?'nav-icon-link active':'nav-icon-link'} aria-label="Knowledge Discovery" title="Knowledge Discovery" onClick={openKnowledge}><Network size={19}/></button><button type="button" className={page==='scroll'&&!selectedStory?'nav-icon-link active':'nav-icon-link'} aria-label="Scroll" title="Scroll" onClick={()=>{setAdminView(false);window.location.hash='today';setPage('scroll');setSelectedStory(null);setSelectedArticle(null);setResumeScrollY(null);localStorage.removeItem(ACTIVE_READER_KEY);window.scrollTo({top:0,behavior:'smooth'})}}><ScrollText size={19}/></button><button type="button" className={page==='library'&&!selectedStory?'nav-icon-link active':'nav-icon-link'} aria-label="Library" onClick={()=>{setAdminView(false);window.location.hash='today';setPage('library');setSelectedStory(null);setSelectedArticle(null);setResumeScrollY(null);localStorage.removeItem(ACTIVE_READER_KEY);window.scrollTo({top:0,behavior:'smooth'})}}><Bookmark size={19}/></button>
      {!isAdmin&&<button type="button" className="nav-icon-link" aria-label="About" title="About" onClick={()=>{window.scrollTo({top:document.getElementById('about')?.offsetTop||document.body.scrollHeight,behavior:'smooth'})}}><Info size={19}/></button>}
      {isAdmin&&<button type="button" className={adminView?'nav-icon-link active':'nav-icon-link'} aria-label="Admin" onClick={()=>{setAdminView(true);window.location.hash='admin';window.scrollTo({top:0,behavior:'smooth'})}}><ShieldCheck size={19}/></button>}
    </nav>}
    {adminView && isAdmin ? <AdminDashboard/> : selectedStory ? <>
      <div className="reading-progress-track"><div className="reading-progress-fill" style={{width:readingProgress+'%'}}/></div>{hasScrolledArticle&&storySections.length>0&&<nav className="mobile-article-subnav" aria-label="Article sections"><span>IN THIS STORY</span>{storySections.map((section,index)=><a key={section.heading} href={selectedStory.id===1?'#'+['article-city','article-plan','article-evidence','article-preservation'][index]:'#'+makeSectionId(section.heading)}>{section.heading}</a>)}</nav>}
      <main className="article-page">
        <button className="back-link" onClick={closeArticle}><ArrowRight size={15}/> Back to TATTVA</button>
        <div className="article-heading"><div className="story-meta">{selectedStory.category} <span>·</span> {readTimeLabel} <span>·</span> EDITORIAL EDITION</div><h1>{selectedStory.title}</h1><p className="article-deck">{selectedStory.excerpt}</p><div className="article-byline"><span className="byline-mark">t.</span><span><b>{selectedStory.authorName||'TATTVA Editorial'}</b><small>Research-led knowledge, thoughtfully told</small></span><span className="byline-spacer"/><button className={liked.some(id=>String(id)===String(selectedStory.id))?'article-action active':'article-action'} onClick={()=>void toggleLike(selectedStory.id)} aria-label={liked.some(id=>String(id)===String(selectedStory.id))?'Unlike article':'Like article'}><Heart size={16} fill={liked.some(id=>String(id)===String(selectedStory.id))?'currentColor':'none'}/>{liked.some(id=>String(id)===String(selectedStory.id))?'Liked':'Like'}</button><button className={saved.includes(selectedStory.id)?'article-action active':'article-action'} onClick={()=>toggleSave(selectedStory.id)}><Bookmark size={16} fill={saved.includes(selectedStory.id)?'currentColor':'none'}/>{saved.includes(selectedStory.id)?'Saved':'Save'}</button><button className="article-action" onClick={shareArticle}><ArrowUpRight size={16}/>Share</button>{selectedStory.authorId&&<button className={followedEditors.includes(selectedStory.authorId)?'article-action active':'article-action'} onClick={async()=>{if(!session){setAuthOpen(true);return}if(!supabase)return;const exists=followedEditors.includes(selectedStory.authorId!);const result=exists?await supabase.from('editor_follows').delete().eq('follower_id',session.user.id).eq('editor_id',selectedStory.authorId):await supabase.from('editor_follows').insert({follower_id:session.user.id,editor_id:selectedStory.authorId});if(!result.error)setFollowedEditors(v=>exists?v.filter(id=>id!==selectedStory.authorId):[...v,selectedStory.authorId!])}}>{followedEditors.includes(selectedStory.authorId)?'Following':'Follow editor'}</button>}</div></div>
        <figure className="article-hero-image"><img src={selectedStory.image} alt={selectedStory.title} onError={e=>{e.currentTarget.onerror=null;e.currentTarget.src=categoryImage(selectedStory.category)}}/><figcaption>Illustrative image for this article. Add a credited source image in the editorial workspace when available.</figcaption></figure>
        <div className="article-layout"><aside className="article-aside"><span className="section-kicker">IN THIS STORY</span>{storySections.length > 0 ? storySections.map(section=><a key={section.heading} href={'#'+makeSectionId(section.heading)}>{section.heading}</a>) : <span className="article-aside-loading">Loading story sections…</span>}<div className="reading-time"><Clock3 size={15}/> {readTimeLabel}</div></aside><article className="article-content"><p className="article-lead">{selectedStory.id===1?'What can a city built thousands of years ago teach us about how people organise everyday life? At Mohenjo-daro, the answer is written into streets, bricks, wells and drains.':selectedStory.excerpt}</p>{selectedStory.id===1 ? <>{articleSections.map((section,i)=><section id={['article-city','article-plan','article-evidence','article-preservation'][i]} key={section.heading}><h2>{section.heading}</h2>{section.paragraphs.map(p=><p key={p}>{p}</p>)}</section>)}<div className="article-takeaway"><span className="section-kicker">THE IDEA TO TAKE WITH YOU</span><p>Mohenjo-daro is not only a collection of ancient buildings. It is physical evidence of a community that planned streets, water access and sanitation as connected parts of urban life.</p></div><section className="sources-section"><h2>Sources & further reading</h2><p>This article is based on institutional heritage documentation. Links open the original sources.</p><a href="https://whc.unesco.org/en/list/138/" target="_blank" rel="noreferrer">UNESCO World Heritage Centre — Archaeological Ruins at Moenjodaro <ArrowUpRight size={14}/></a><a href="https://doam.gov.pk/public/world-heritage-sites/20" target="_blank" rel="noreferrer">Department of Archaeology and Museums, Government of Pakistan — Mohenjo Daro <ArrowUpRight size={14}/></a><p className="source-note">Editorial note: the Indus script remains undeciphered; claims about specific rulers, language or religious practices should be treated cautiously where the evidence is inconclusive.</p></section></> : selectedArticle ? <>{storySections.map(section=><section id={makeSectionId(section.heading)} key={section.heading}><h2>{section.heading}</h2>{section.paragraphs.map((paragraph,index)=><p key={index}>{paragraph}</p>)}</section>)}{selectedArticle.sources.length>0&&<section className="sources-section"><h2>Sources & further reading</h2>{selectedArticle.sources.map((source,index)=><a key={index} href={source.url} target="_blank" rel="noreferrer">{source.label||source.url} <ArrowUpRight size={14}/></a>)}</section>}</> : <div className="article-takeaway"><span className="section-kicker">EDITORIAL STATUS</span><p>This topic is in the TATTVA reading catalogue. Its fully researched article, source review and references are being prepared for publication. We will not present an unfinished summary as a verified article.</p></div>}<div className="article-reactions"><b>What did you think of this story?</b><div>{['Insightful','Curious','Inspiring','Surprising'].map(label=><button key={label} className={articleReactions[selectedStory.tag||'']?.reaction===label?'reaction-btn selected':'reaction-btn'} onClick={async()=>{if(!session){setAuthOpen(true);return}if(!supabase||!selectedStory.tag)return;const key=selectedStory.tag;const old=articleReactions[key]?.reaction;const result=await supabase.from('article_reactions').upsert({article_slug:key,user_id:session.user.id,reaction:label},{onConflict:'article_slug,user_id'});if(!result.error)setArticleReactions(v=>({...v,[key]:{reaction:label,count:(v[key]?.count||0)+(old?0:1)}}))}}>{label}{articleReactions[selectedStory.tag||'']?.count ? ` (${articleReactions[selectedStory.tag||'']?.count})` : ''}</button>)}</div></div><div className="article-end"><span>YOU’VE REACHED THE END</span><button className="story-link" onClick={closeArticle}>Back to today’s edition <ArrowRight size={16}/></button></div>{relatedStories.length>0&&<section className="related-stories"><div className="related-stories-heading"><span className="section-kicker">KEEP EXPLORING</span><h2>Related stories</h2><p>Continue with another perspective from the TATTVA journal.</p></div><div className="related-stories-grid">{relatedStories.map(story=><button type="button" className="related-story-card" key={String(story.id)} onClick={()=>void openArticle(story)}><img src={story.image} alt=""/><span className="story-meta">{story.category} · {story.time}</span><b>{story.title}</b><span className="related-story-link">Read story <ArrowRight size={14}/></span></button>)}</div></section>}{nextStory&&<button type="button" className="next-story-card" onClick={()=>void openArticle(nextStory)}><span className="next-story-copy"><span className="section-kicker">UP NEXT IN TATTVA</span><b>{nextStory.title}</b><small>{nextStory.category} · {nextStory.time}</small><span className="next-story-action">Continue to next story <ArrowRight size={15}/></span></span><span className="next-story-image"><img src={nextStory.image} alt=""/></span></button>}</article></div>
      </main>
    </> : <>
    <main>
      {page==='home' ? <section className="publication-home">
        <div className="publication-heading"><span className="section-kicker">TATTVA JOURNAL · KNOWLEDGE, THOUGHTFULLY TOLD</span><h1>Explore ideas.<br/><em>Understand the world.</em></h1><p>Read editor-curated stories across history, geography, science, culture and more.</p><button className="primary-btn" onClick={openDiscover}>Browse all published stories <ArrowRight size={16}/></button></div>
        {dailyEditions.morning && <section className="daily-editions"><div className="daily-editions-heading"><span className="section-kicker">YOUR DAILY KNOWLEDGE ROUTINE</span><h2>Today on TATTVA.</h2><p>Two thoughtful reads, chosen for your day.</p></div><div className="daily-edition-grid">{([{label:'Morning Edition',story:dailyEditions.morning,icon:'☀'},{label:'Evening Edition',story:dailyEditions.evening,icon:'☾'}] as const).map(({label,story,icon})=>story ? <article className="daily-edition-card" key={label}><div className="daily-edition-label"><span>{icon} {label}</span><small>{story.editionSlot=== (label.startsWith('Morning')?'morning':'evening')?'EDITOR’S PICK':'DAILY PICK'}</small></div><button className="daily-edition-open" onClick={()=>openArticle(story)}><img src={story.image} alt={story.title}/><div className="daily-edition-copy"><span className="story-meta">{story.category} · {story.time}</span><h3>{story.title}</h3><p>{story.excerpt}</p><span className="mini-link">Read this edition <ArrowRight size={14}/></span></div></button><div className="daily-edition-save"><button type="button" className={saved.includes(story.id)?'card-read-later saved':'card-read-later'} onClick={()=>void toggleSave(story.id)} aria-label={saved.includes(story.id)?'Remove from Read later':'Read later'} title="Read later"><Bookmark size={15} fill={saved.includes(story.id)?'currentColor':'none'}/></button></div></article> : null)}</div></section>}
        {recommendedStories.length>0&&<section className="category-shelf personalised-recommendations"><div className="shelf-heading"><div><span className="section-kicker">{readingHistory.length>0?'BASED ON YOUR READING':'A GOOD PLACE TO BEGIN'}</span><h2>{readingHistory.length>0?'Picked for your interests':'Recommended reads'}</h2></div></div><div className="publication-cards">{recommendedStories.map(story=><article className="publication-card" key={story.id}><button className="publication-card-open" onClick={()=>void openArticle(story)}><img src={story.image} alt={story.title}/><span className="story-meta">{story.category} · {story.time}</span><h3>{story.title}</h3><p>{story.excerpt}</p></button><div className="publication-card-actions"><span className="publication-author">Recommended for you</span><button type="button" className={saved.includes(story.id)?'card-read-later saved':'card-read-later'} onClick={()=>void toggleSave(story.id)} aria-label={saved.includes(story.id)?'Remove from Read later':'Read later'} title={saved.includes(story.id)?'Saved to Library':'Read later'}><Bookmark size={15} fill={saved.includes(story.id)?'currentColor':'none'}/></button></div></article>)}</div></section>}
        {(continueReading||recentHistory.length>0)&&<section className="reading-hub"><div className="reading-hub-heading"><div><span className="section-kicker">YOUR READING JOURNEY</span><h2>Pick up where you left off.</h2><p>Your reading activity stays on this device.</p></div></div>{continueReading&&<button className="continue-reading-card" onClick={()=>openArticle(continueReading.story)}><img src={continueReading.story.image} alt={continueReading.story.title}/><span className="continue-reading-copy"><small>CONTINUE READING · {continueReading.progress}% COMPLETE</small><b>{continueReading.story.title}</b><span>{continueReading.story.category} · {continueReading.story.time}</span><span className="reading-progress-meter"><i style={{width:continueReading.progress+'%'}}/></span><strong>Continue story <ArrowRight size={14}/></strong></span></button>}{recentHistory.length>0&&<div className="recent-reading-list"><div className="recent-reading-title"><h3>Recently viewed</h3><span>{recentHistory.length} of 20 saved</span></div><div className="recent-reading-items">{recentHistory.map(item=><button className="recent-reading-item" key={String(item.story.id)} onClick={()=>openArticle(item.story)}><img src={item.story.image} alt=""/><span><b>{item.story.title}</b><small>{item.story.category} · {item.progress}% read</small></span><ArrowRight size={15}/></button>)}</div></div>}</section>}
        {Array.from(new Set(publishedArticles.map(a=>a.category))).map(category=><section className="category-shelf" key={category}><div className="shelf-heading"><div><span className="section-kicker">EXPLORE BY TOPIC</span><h2>{category}</h2></div><button className="text-link" onClick={()=>{setSelectedCategories([category]);openDiscover()}}>View all <ArrowRight size={15}/></button></div><div className="publication-cards">{publishedArticles.filter(a=>a.category===category).slice(0,4).map(story=><article className="publication-card" key={story.id}><button className="publication-card-open" onClick={()=>openArticle(story)}><img src={story.image} alt={story.title}/><span className="story-meta">{story.category} · {story.time}</span><h3>{story.title}</h3><p>{story.excerpt}</p></button><div className="publication-card-actions"><span className="publication-author">By {story.authorName||'TATTVA Editorial'}</span><button type="button" className={saved.includes(story.id)?'card-read-later saved':'card-read-later'} onClick={()=>void toggleSave(story.id)} aria-label={saved.includes(story.id)?'Remove from Read later':'Read later'} title={saved.includes(story.id)?'Saved to Library':'Read later'}><Bookmark size={15} fill={saved.includes(story.id)?'currentColor':'none'}/></button></div></article>)}</div></section>)}
        {publishedArticles.length===0&&<div className="publication-empty"><h2>New stories are on their way.</h2><p>Editor-published articles will appear here, organised by category.</p></div>}
      </section> : page==='knowledge' ? <KnowledgeDiscovery/> : page==='scroll' ? <ScrollFeed session={session} isAdmin={isAdmin} initialFactKey={scrollFactTarget} onExit={()=>{openDiscover();window.scrollTo({top:0,behavior:'auto'})}}/> : page==='discover' ? <section className="discover-page">
        <div className="discover-title"><span className="section-kicker">THE TATTVA CATALOGUE</span><h1>Discover.</h1><p>Every story published by the TATTVA editorial team, gathered in one place.</p></div>
        <div className="discover-toolbar"><div className="discover-controls"><button type="button" className="nav-icon-link discover-filter-trigger" aria-label="Filter articles" title="Filter articles" onClick={openFilters}><SlidersHorizontal size={18}/><span>Filter</span>{selectedCategories.length>0&&<i>{selectedCategories.length}</i>}</button>{selectedCategories.length>0&&<span className="discover-filter-summary">{selectedCategories.length} topic{selectedCategories.length===1?'':'s'} selected</span>}</div><div className="search-box"><Search size={17}/><input aria-label="Search published articles" placeholder="Search the catalogue…" value={query} onChange={e=>setQuery(e.target.value)}/></div></div>{filterOpen&&<div className="discover-filter-backdrop" role="presentation" onClick={()=>setFilterOpen(false)}><section className="discover-filter-panel" role="dialog" aria-modal="true" aria-labelledby="discover-filter-title" onClick={e=>e.stopPropagation()}><div className="discover-filter-heading"><div><span className="section-kicker">PERSONALISE YOUR READING</span><h2 id="discover-filter-title">Filter articles</h2></div><button type="button" className="discover-filter-close" aria-label="Close filters" onClick={()=>setFilterOpen(false)}><X size={18}/></button></div><div className="discover-filter-section"><b>Topics</b><p>Select one or more categories. Leave everything unchecked to show all topics.</p><div className="discover-filter-options">{categories.map(category=><label className="discover-filter-option" key={category}><input type="checkbox" checked={draftCategories.includes(category)} onChange={()=>toggleDraftCategory(category)}/><span>{category}</span></label>)}</div></div><div className="discover-filter-section discover-sort-section"><b>Sort by</b><select aria-label="Sort articles" value={draftSortOrder} onChange={e=>setDraftSortOrder(e.target.value as 'random'|'newest'|'oldest'|'az')}><option value="random">Fresh mix</option><option value="newest">Latest first</option><option value="oldest">Oldest first</option><option value="az">Title A–Z</option></select></div><div className="discover-filter-actions"><button type="button" className="discover-filter-reset" onClick={()=>{setDraftCategories([]);setDraftSortOrder('random')}}>Clear filters</button><button type="button" className="primary-btn" onClick={applyFilters}>Show articles <ArrowRight size={15}/></button></div></section></div>}
        <div className="publication-cards discover-cards">{filtered.map(story=><article className="publication-card" key={story.id}><button className="publication-card-open" onClick={()=>openArticle(story)}><img src={story.image} alt={story.title}/><span className="story-meta">{story.category} · {story.time}</span><h3>{story.title}</h3><p>{story.excerpt}</p></button><div className="publication-card-actions"><span className="publication-author">By {story.authorName||'TATTVA Editorial'}</span><button type="button" className={saved.includes(story.id)?'card-read-later saved':'card-read-later'} onClick={()=>void toggleSave(story.id)} aria-label={saved.includes(story.id)?'Remove from Read later':'Read later'} title={saved.includes(story.id)?'Saved to Library':'Read later'}><Bookmark size={15} fill={saved.includes(story.id)?'currentColor':'none'}/></button></div></article>)}</div>
        {filtered.length===0&&<div className="publication-empty"><h2>No published stories found.</h2><p>Try another topic or search term.</p></div>}
      </section>
      :     <section className="library-section app-library library-page" id="library"><div className="library-strip"><div className="library-icon"><Bookmark size={20}/></div><div><span className="section-kicker">YOUR PERSONAL COLLECTION</span><b>My Library</b><p>{session ? "Signed in as " + session.user.email + ". Your saved stories sync to your account." : "Sign in to keep your saved stories across devices."}</p></div><span className="saved-count">{saved.length+liked.length} items</span></div><div className="library-heading"><h2>Liked stories</h2><span>{liked.length} {liked.length===1?'article':'articles'}</span></div>{!session?<div className="library-empty"><p>Sign in to view your liked stories.</p></div>:liked.length===0?<div className="library-empty"><p>Stories you like will appear here.</p></div>:<div className="library-list">{allStories.filter(story=>liked.some(id=>String(id)===String(story.id))).map(story=><article className="library-item" key={'liked-'+story.id}><img src={story.image} alt={story.title}/><div className="library-item-copy"><div className="story-meta">{story.category} · {story.time}</div><h3>{story.title}</h3><button className="mini-link" onClick={()=>openArticle(story)}>Read article <ArrowRight size={14}/></button></div><button className="library-remove" onClick={()=>void toggleLike(story.id)} aria-label="Unlike story"><Heart size={16} fill="currentColor"/></button></article>)}</div>}<div className="library-heading"><h2>Liked facts</h2><span>{likedScrollFacts.length} {likedScrollFacts.length===1?'fact':'facts'}</span></div>{!session?<div className="library-empty"><p>Sign in to view your liked Scroll facts.</p></div>:likedScrollFacts.length===0?<div className="library-empty"><p>Facts you like in Scroll will appear here.</p></div>:<div className="liked-facts-compact">{likedScrollFacts.map(item=><article className="liked-fact-mini" key={item.key}><button type="button" className="liked-fact-open" onClick={()=>{setScrollFactTarget(item.key);setPage('scroll');window.scrollTo({top:0,behavior:'smooth'})}}><img src={item.image||categoryImage(item.category)} alt="" loading="lazy"/><span><small>{item.category}</small><b>{item.title}</b></span></button><button type="button" className="liked-fact-unlike" aria-label="Unlike fact" onClick={async()=>{if(!supabase||!session)return;const {error}=await supabase.from('scroll_likes').delete().eq('story_key',item.key).eq('user_id',session.user.id);if(error){window.alert('Could not remove liked fact: '+error.message);return}setLikedScrollFacts(current=>current.filter(f=>f.key!==item.key))}}><Heart size={14} fill="currentColor"/></button></article>)}</div>}<div className="library-heading"><h2>Read later</h2><span>{saved.length} {saved.length===1?'article':'articles'}</span></div>{!session?<div className="library-empty"><p>Sign in to view and sync your personal reading library.</p><button className="primary-btn" onClick={()=>setAuthOpen(true)}>Sign in <ArrowRight size={15}/></button></div>:saved.length===0?<div className="library-empty"><p>Your Read later collection is waiting. Save a story to find it here.</p></div>:<div className="library-list">{allStories.filter(story=>saved.includes(story.id)).map(story=><article className="library-item" key={story.id}><img src={story.image} alt={story.title}/><div className="library-item-copy"><div className="story-meta">{story.category} · {story.time}</div><h3>{story.title}</h3><p>{story.excerpt}</p><button className="mini-link" onClick={()=>openArticle(story)}>Read article <ArrowRight size={14}/></button></div><button className="library-remove" onClick={()=>toggleSave(story.id)} aria-label="Remove saved story"><X size={17}/></button></article>)}</div>}</section>
      }
    </main>


    </>}
    {authOpen&&<AuthModal session={session} initialMode={authInitialMode} onClose={()=>setAuthOpen(false)} onSession={setSession}/>}
    {welcomeOpen&&<div className="welcome-backdrop"><section className="welcome-card"><span className="brand-mark">t.</span><span className="section-kicker">WELCOME TO TATTVA</span><h2>A curious mind is always welcome.</h2><p>Create a free account to save stories, react and follow editors — or continue as a guest and start reading.</p><button className="primary-btn" onClick={()=>{setWelcomeOpen(false);setAuthInitialMode('signup');setAuthOpen(true);localStorage.setItem('tattva-visitor-choice','account')}}>Create an account <ArrowRight size={16}/></button><button className="guest-btn" onClick={()=>{setWelcomeOpen(false);localStorage.setItem('tattva-visitor-choice','guest')}}>Continue as a guest</button></section></div>}
    <div className="floating-ai">
      {aiOpen&&<section className="floating-ai-panel"><div className="floating-ai-head"><b><Sparkles size={16}/> Explore with AI</b><button onClick={()=>setAiOpen(false)} aria-label="Close AI assistant"><X size={17}/></button></div><div className="floating-ai-messages">{chatMessages.slice(-8).map((m,i)=><div className={m.role==='user'?'float-user float-message':'float-answer float-message'} key={i}><p>{m.content}</p>{m.role==='assistant'&&m.sources&&m.sources.length>0&&<div className="answer-sources"><b>Sources</b>{m.sources.slice(0,6).map(source=><a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.title}<ArrowUpRight size={12}/></a>)}</div>}{m.role==='assistant'&&m.followUps&&m.followUps.length>0&&<div className="answer-followups"><b>Explore next</b>{m.followUps.map((follow,index)=><button key={index} type="button" onClick={()=>void explore(follow)}>{follow}<ArrowRight size={12}/></button>)}</div>}</div>)}{answerBusy&&<p className="float-answer">Thinking…</p>}</div><form className="floating-ai-input" onSubmit={e=>{e.preventDefault();void explore(ask);}}><input value={ask} onChange={e=>setAsk(e.target.value)} placeholder="Ask TATTVA anything…"/><button disabled={answerBusy} aria-label="Send question"><Send size={16}/></button></form></section>}
      <button className="floating-ai-trigger" onClick={()=>setAiOpen(v=>!v)} aria-label="Explore with AI"><Sparkles size={21}/></button>
    </div>
    <footer id="about"><a className="brand" href="#"><span className="brand-mark">t.</span><span>TATTVA</span></a><p>Discover the essence of everything.</p><span className="footer-copy">A thoughtful little corner of the internet. © 2026 TATTVA</span></footer>
  </div>
}
export default App