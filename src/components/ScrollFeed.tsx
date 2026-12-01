import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ArrowLeft, Check, Heart, ImagePlus, MessageCircle, Send, Share2, Sparkles, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import './ScrollFeed.css'

type Fact = { id:string; user_id:string; title:string; body:string; image_url:string|null; author_name:string; status:'pending'|'published'|'rejected'; created_at:string }
type Comment = { id:string; story_key:string; user_id:string; author_name:string; body:string; created_at:string }
type Props = { session:Session|null; isAdmin:boolean; onExit:()=>void }
type FeedItem = { key:string; title:string; category:string; text:string; image:string; author:string; fact?:Fact; date?:string }

const authorLabel=(session:Session|null)=>String(session?.user.user_metadata?.given_name||session?.user.user_metadata?.name||session?.user.email?.split('@')[0]||'TATTVA reader').slice(0,60)

const starterFacts:FeedItem[]=[
  {key:'tattva-fact-venus-day',title:'A day on Venus lasts longer than its year',category:'SPACE & PLANETS',text:'Venus takes about 243 Earth days to complete one rotation on its axis, but only about 225 Earth days to orbit the Sun. Its slow spin means a single rotation takes longer than a Venusian year.',image:'https://images.unsplash.com/photo-1614728894747-a83421e2b9c9?auto=format&fit=crop&w=1200&q=85',author:'TATTVA Editorial'},
  {key:'tattva-fact-octopus-hearts',title:'An octopus has three hearts',category:'LIVING WORLD',text:'Two hearts pump blood through the gills, while a third sends it around the rest of the body. Its blood is blue because it uses a copper-containing protein called haemocyanin to carry oxygen.',image:'https://images.unsplash.com/photo-1545670723-196ed0954986?auto=format&fit=crop&w=1200&q=85',author:'TATTVA Editorial'},
  {key:'tattva-fact-lightning',title:'Lightning is hotter than the Sun’s surface',category:'EARTH & SCIENCE',text:'The air in a lightning channel can briefly reach around 30,000°C—roughly five times the temperature of the Sun’s visible surface. That extreme heating makes the surrounding air expand explosively, creating thunder.',image:'https://images.unsplash.com/photo-1605727216801-e27ce1d0cc28?auto=format&fit=crop&w=1200&q=85',author:'TATTVA Editorial'},
  {key:'tattva-fact-sharks-trees',title:'Sharks are older than trees',category:'NATURAL HISTORY',text:'Shark ancestors were swimming in Earth’s oceans more than 400 million years ago. The earliest widely recognised trees appeared later, around 385 million years ago. Both lineages have changed enormously since then.',image:'https://images.unsplash.com/photo-1560275619-4662e36fa65c?auto=format&fit=crop&w=1200&q=85',author:'TATTVA Editorial'},
  {key:'tattva-fact-banana-berry',title:'Botanically, a banana is a berry',category:'BIOLOGY & FOOD',text:'In botanical terms, berries develop from a single flower’s ovary and usually contain seeds inside their fleshy fruit. Bananas fit that definition, while strawberries do not: their tiny surface “seeds” are actually individual fruits.',image:'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=1200&q=85',author:'TATTVA Editorial'},
  {key:'tattva-fact-water-triple-point',title:'Water can exist as solid, liquid and gas at once',category:'PHYSICS',text:'At water’s triple point—about 0.01°C and 611.657 pascals—ice, liquid water and water vapour can coexist in equilibrium. It is a precise physical condition, not something that happens in an ordinary kitchen.',image:'https://images.unsplash.com/photo-1530053969600-caed2596d242?auto=format&fit=crop&w=1200&q=85',author:'TATTVA Editorial'},
  {key:'tattva-fact-eiffel-expansion',title:'The Eiffel Tower changes height with the seasons',category:'ENGINEERING & DESIGN',text:'Iron expands when heated and contracts when cooled. In hot weather, thermal expansion can make the Eiffel Tower around 10 to 15 centimetres taller; the effect reverses as temperatures fall.',image:'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=1200&q=85',author:'TATTVA Editorial'},

  {key:'tattva-fact-himalayas-grow',title:'The Himalayas are still rising',category:'GEOGRAPHY',text:'The Indian and Eurasian tectonic plates continue to push against one another. This ongoing collision is responsible for the continuing uplift of the Himalayan region, although erosion and earthquakes also shape its changing landscape.',image:'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=85',author:'TATTVA Editorial'},
  {key:'tattva-fact-sahara-green',title:'The Sahara was once much greener',category:'EARTH HISTORY',text:'During the African Humid Period, roughly 11,000 to 5,000 years ago, parts of today’s Sahara had lakes, grasslands and rivers. Changes in Earth’s orbit altered monsoon patterns and gradually made the region much drier.',image:'https://images.unsplash.com/photo-1509316785289-025f5b846b35?auto=format&fit=crop&w=1200&q=85',author:'TATTVA Editorial'},
  {key:'tattva-fact-antarctica-freshwater',title:'Antarctica holds most of Earth’s fresh water ice',category:'PLANET EARTH',text:'The Antarctic Ice Sheet contains about 70 percent of the planet’s fresh water, locked up in ice. If it melted completely, global sea levels would rise by many tens of metres, which is why changes there matter worldwide.',image:'https://images.unsplash.com/photo-1517299321609-52687d1bc55a?auto=format&fit=crop&w=1200&q=85',author:'TATTVA Editorial'},
  {key:'tattva-fact-indus-urban',title:'The Indus cities had remarkably planned streets',category:'INDIAN HISTORY',text:'At sites such as Mohenjo-daro and Harappa, archaeologists have found organised street layouts, baked-brick buildings and sophisticated drainage systems. These features show the scale of urban planning in the Indus civilisation over four thousand years ago.',image:'https://images.unsplash.com/photo-1561361513-2d000a50f0dc?auto=format&fit=crop&w=1200&q=85',author:'TATTVA Editorial'},
  {key:'tattva-fact-sound-water',title:'Sound travels faster through water than air',category:'PHYSICS',text:'At typical room temperatures, sound travels around 343 metres per second in air and roughly 1,480 metres per second in fresh water. Water’s greater density and elasticity allow pressure vibrations to travel faster.',image:'https://images.unsplash.com/photo-1500375592092-40eb2168fd21?auto=format&fit=crop&w=1200&q=85',author:'TATTVA Editorial'}
]

export default function ScrollFeed({session,isAdmin,onExit}:Props){
  const [facts,setFacts]=useState<Fact[]>([])
  const [likes,setLikes]=useState<{story_key:string;user_id:string}[]>([])
  const [comments,setComments]=useState<Comment[]>([])
  const [loading,setLoading]=useState(true)
  const [composerOpen,setComposerOpen]=useState(false)
  const [title,setTitle]=useState('')
  const [body,setBody]=useState('')
  const [image,setImage]=useState<File|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [commenting,setCommenting]=useState<string|null>(null)
  const [commentDrafts,setCommentDrafts]=useState<Record<string,string>>({})
  const [expandedComments,setExpandedComments]=useState<string[]>([])
  const [pendingOnly,setPendingOnly]=useState(false)

  const load=useCallback(async()=>{
    if(!supabase){setLoading(false);return}
    setLoading(true)
    const [factResult,likeResult,commentResult]=await Promise.all([
      supabase.from('scroll_posts').select('*').order('created_at',{ascending:false}),
      supabase.from('scroll_likes').select('story_key,user_id'),
      supabase.from('scroll_comments').select('*').order('created_at',{ascending:true})
    ])
    if(factResult.error)setError(factResult.error.message)
    else setFacts((factResult.data||[]) as Fact[])
    if(!likeResult.error)setLikes(likeResult.data||[])
    if(!commentResult.error)setComments((commentResult.data||[]) as Comment[])
    setLoading(false)
  },[])
  useEffect(()=>{void load()},[load])

  const items=useMemo<FeedItem[]>(()=>{
    const community=facts.filter(f=>f.status==='published'||(isAdmin&&f.status==='pending')).map(f=>({key:'fact:'+f.id,title:f.title,category:'COMMUNITY FACT',text:f.body,image:f.image_url||'',author:f.author_name||'TATTVA reader',fact:f,date:f.created_at}))
    return [...community,...starterFacts].sort((a,b)=>(b.date||'').localeCompare(a.date||''))
  },[facts,isAdmin])
  const visibleItems=useMemo(()=>pendingOnly?items.filter(item=>item.fact?.status==='pending'):items.filter(item=>!item.fact||item.fact.status==='published'),[items,pendingOnly])
  const myLikes=new Set(likes.filter(l=>l.user_id===session?.user.id).map(l=>l.story_key))
  const likeCount=(key:string)=>likes.filter(l=>l.story_key===key).length
  const storyComments=(key:string)=>comments.filter(c=>c.story_key===key)

  const toggleLike=async(key:string)=>{
    if(!session){setError('Sign in to like a Scroll story.');return}
    if(!supabase)return
    const existing=likes.some(l=>l.story_key===key&&l.user_id===session.user.id)
    setLikes(current=>existing?current.filter(l=>!(l.story_key===key&&l.user_id===session.user.id)):[...current,{story_key:key,user_id:session.user.id}])
    const result=existing?await supabase.from('scroll_likes').delete().eq('story_key',key).eq('user_id',session.user.id):await supabase.from('scroll_likes').insert({story_key:key,user_id:session.user.id})
    if(result.error){setError(result.error.message);void load()}
  }
  const share=async(item:FeedItem)=>{
    const url=window.location.href
    try{if(navigator.share)await navigator.share({title:item.title,text:item.text,url});else{await navigator.clipboard.writeText(url);setNotice('Story link copied to clipboard.')}}
    catch{/* Share sheet dismissed. */}
  }
  const submitComment=async(event:FormEvent,key:string)=>{
    event.preventDefault()
    if(!session){setError('Sign in to comment on a Scroll story.');return}
    if(!supabase)return
    const text=(commentDrafts[key]||'').trim()
    if(!text)return
    setCommenting(key);setError('')
    const payload={story_key:key,user_id:session.user.id,author_name:authorLabel(session),body:text}
    const {data,error:insertError}=await supabase.from('scroll_comments').insert(payload).select('*').single()
    if(insertError)setError(insertError.message)
    else{setComments(current=>[...current,data as Comment]);setCommentDrafts(current=>({...current,[key]:''}))}
    setCommenting(null)
  }
  const submitFact=async(event:FormEvent)=>{
    event.preventDefault()
    if(!session){setError('Sign in to share a fact with the TATTVA community.');return}
    if(!supabase)return
    if(!title.trim()||!body.trim()){setError('Add a title and a short explanation.');return}
    setBusy(true);setError('');setNotice('')
    try{
      let imageUrl:string|null=null
      if(image){
        if(!image.type.startsWith('image/'))throw new Error('Choose an image file.')
        if(image.size>5*1024*1024)throw new Error('Image must be 5 MB or smaller.')
        const ext=image.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg'
        const path=session.user.id+'/'+Date.now()+'.'+ext
        const {error:uploadError}=await supabase.storage.from('scroll-images').upload(path,image,{upsert:false,contentType:image.type})
        if(uploadError)throw uploadError
        imageUrl=supabase.storage.from('scroll-images').getPublicUrl(path).data.publicUrl
      }
      const {error:insertError}=await supabase.from('scroll_posts').insert({user_id:session.user.id,title:title.trim(),body:body.trim(),image_url:imageUrl,author_name:authorLabel(session),status:'pending'})
      if(insertError)throw insertError
      setTitle('');setBody('');setImage(null);setComposerOpen(false);setNotice('Your fact has been submitted for editorial review. It will appear in Scroll after approval.')
      if(isAdmin)await load()
    }catch(caught){setError(caught instanceof Error?caught.message:'Could not submit your fact.')}
    finally{setBusy(false)}
  }
  const moderate=async(fact:Fact,status:'published'|'rejected')=>{
    if(!supabase||!isAdmin)return
    const {error:updateError}=await supabase.from('scroll_posts').update({status,approved_by:session?.user.id||null,approved_at:status==='published'?new Date().toISOString():null}).eq('id',fact.id)
    if(updateError)setError(updateError.message)
    else{setFacts(current=>current.map(item=>item.id===fact.id?{...item,status}:item));setNotice(status==='published'?'Fact approved and published.':'Fact rejected.')}
  }

  return <section className="scroll-page">
    <header className="scroll-heading"><button type="button" className="scroll-exit" onClick={onExit} aria-label="Exit Scroll"><ArrowLeft size={18}/><span>Back</span></button><div className="scroll-heading-title"><span className="section-kicker">TATTVA · THE DAILY CURIOSITY FEED</span><h1>Scroll.</h1><p>Small discoveries. Big ideas. One thoughtful moment at a time.</p></div><button className="scroll-compose-trigger" onClick={()=>setComposerOpen(v=>!v)}><Sparkles size={16}/> Share a fact</button></header>
    {isAdmin&&<div className="scroll-admin-tools"><button className={!pendingOnly?'selected':''} onClick={()=>setPendingOnly(false)}>Published feed</button><button className={pendingOnly?'selected':''} onClick={()=>setPendingOnly(true)}>Pending review ({facts.filter(f=>f.status==='pending').length})</button></div>}
    {notice&&<p className="scroll-notice">{notice}</p>}{error&&<p className="scroll-error">{error}</p>}
    {composerOpen&&<form className="scroll-composer" onSubmit={submitFact}><div className="scroll-composer-head"><div><span className="section-kicker">COMMUNITY CONTRIBUTION</span><h2>Share something worth knowing.</h2></div><button type="button" aria-label="Close" onClick={()=>setComposerOpen(false)}><X size={18}/></button></div><label>Fact title<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} placeholder="A clear, curious headline" required/></label><label>Short explanation<textarea value={body} onChange={e=>setBody(e.target.value)} maxLength={1200} rows={4} placeholder="Explain the fact in a few sentences…" required/></label><label className="scroll-upload"><ImagePlus size={17}/><span>{image?image.name:'Add an image (optional, up to 5 MB)'}</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e:ChangeEvent<HTMLInputElement>)=>setImage(e.target.files?.[0]||null)}/></label><div className="scroll-composer-foot"><small>Every contribution is reviewed by the TATTVA editorial team before publication.</small><button className="primary-btn" disabled={busy}>{busy?'Submitting…':'Submit for review'} <Send size={14}/></button></div></form>}
    {loading?<div className="scroll-empty">Loading your feed…</div>:visibleItems.length===0?<div className="scroll-empty">{pendingOnly?'There are no facts waiting for review.':'No facts yet. Be the first to share something worth knowing.'}</div>:<div className="scroll-feed">{visibleItems.map(item=><article className="scroll-card" key={item.key}>
      {item.image&&<img className="scroll-card-image" src={item.image} alt={item.title} loading="lazy"/>}
      <div className="scroll-card-content"><div className="scroll-card-meta"><span>{item.category}</span>{item.date&&<time>{new Date(item.date).toLocaleDateString()}</time>}</div><h2>{item.title}</h2><p>{item.text}</p><div className="scroll-card-byline">By {item.author}</div>
        
        <div className="scroll-card-actions"><button className={myLikes.has(item.key)?'liked':''} onClick={()=>void toggleLike(item.key)}><Heart size={17} fill={myLikes.has(item.key)?'currentColor':'none'}/> Like <span>{likeCount(item.key)}</span></button><button onClick={()=>setExpandedComments(current=>current.includes(item.key)?current.filter(k=>k!==item.key):[...current,item.key])}><MessageCircle size={17}/> Comment <span>{storyComments(item.key).length}</span></button><button onClick={()=>void share(item)}><Share2 size={17}/> Share</button></div>
        {expandedComments.includes(item.key)&&<div className="scroll-comments"><div className="scroll-comments-list">{storyComments(item.key).map(comment=><div className="scroll-comment" key={comment.id}><b>{comment.author_name}</b><p>{comment.body}</p><time>{new Date(comment.created_at).toLocaleString()}</time></div>)}</div><form onSubmit={e=>void submitComment(e,item.key)}><input value={commentDrafts[item.key]||''} onChange={e=>setCommentDrafts(current=>({...current,[item.key]:e.target.value}))} placeholder={session?'Add a thoughtful comment…':'Sign in to comment'} maxLength={500}/><button disabled={commenting===item.key||!(commentDrafts[item.key]||'').trim()} aria-label="Post comment"><Send size={15}/></button></form></div>}
        {isAdmin&&item.fact?.status==='pending'&&<div className="scroll-moderation"><span>Awaiting editorial approval</span><button onClick={()=>void moderate(item.fact!,'published')}><Check size={14}/> Approve</button><button onClick={()=>void moderate(item.fact!,'rejected')}>Reject</button></div>}
      </div></article>)}</div>}
    <p className="scroll-footer-note">A little knowledge, every day. Explore further through the full TATTVA journal.</p>
  </section>
}
