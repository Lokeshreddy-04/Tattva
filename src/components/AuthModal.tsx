import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, LogOut, X } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

type Props = { session: Session | null; initialMode?: 'signin'|'signup'; onClose: () => void; onSession: (session: Session | null) => void }
export default function AuthModal({session,initialMode='signin',onClose,onSession}:Props) {
  const [mode,setMode]=useState<'signin'|'signup'>(initialMode)
  const [email,setEmail]=useState('')
  const [givenName,setGivenName]=useState(String(session?.user.user_metadata?.given_name||''))
  const [password,setPassword]=useState('')
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setBusy(true);setError('');setMessage('')
    if(!supabase){setError('Supabase is not configured. Add the project URL and anon key to the Cloudflare Worker secrets.');setBusy(false);return}
    if(session){
      const cleanName=givenName.trim()
      if(!cleanName){setError('Please enter your given name.');setBusy(false);return}
      const updated=await supabase.auth.updateUser({data:{given_name:cleanName}})
      setBusy(false)
      if(updated.error){setError(updated.error.message);return}
      const refreshed=await supabase.auth.getSession()
      if(refreshed.data.session)onSession(refreshed.data.session)
      setMessage('Your name has been updated.')
      return
    }
    if(mode==='signup'&&!givenName.trim()){setError('Please enter your given name.');setBusy(false);return}
    const result=mode==='signup'?await supabase.auth.signUp({email,password,options:{data:{given_name:givenName.trim()}}}):await supabase.auth.signInWithPassword({email,password})
    setBusy(false)
    if(result.error){setError(result.error.message);return}
    onSession(result.data.session)
    if(mode==='signup'&&!result.data.session)setMessage('Account created. Check your inbox to confirm your email, then sign in.')
    else {setMessage('Signed in successfully.');onClose()}
  }
  const signOut=async()=>{if(supabase)await supabase.auth.signOut();onSession(null);onClose()}
  return <div className="auth-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title"><button className="auth-close" onClick={onClose} aria-label="Close"><X size={18}/></button><span className="brand-mark auth-mark">t.</span><span className="section-kicker">YOUR PERSONAL READING SPACE</span><h2 id="auth-title">{session?'Your TATTVA account':mode==='signin'?'Welcome back.':'Create your TATTVA account.'}</h2><p className="auth-intro">Save discoveries, build your reading library and pick up where you left off.</p>{session?<><p className="auth-intro">Your email stays private and is never shown on your public TATTVA profile.</p><form className="auth-form" onSubmit={submit}><label>Given name<input type="text" required maxLength={40} autoComplete="given-name" value={givenName} onChange={e=>setGivenName(e.target.value)} placeholder="Your first name"/></label><button className="primary-btn auth-submit" disabled={busy}>{busy?"Saving…":"Save name"} <ArrowRight size={16}/></button></form>{error&&<p className="auth-error">{error}</p>}{message&&<p className="auth-success">{message}</p>}<button className="auth-signout" onClick={signOut}><LogOut size={14}/> Sign out</button></>:<><form className="auth-form" onSubmit={submit}>{mode==="signup"&&<label>Given name<input type="text" required maxLength={40} autoComplete="given-name" value={givenName} onChange={e=>setGivenName(e.target.value)} placeholder="Your first name"/></label>}<label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label><label>Password<input type="password" required minLength={8} autoComplete={mode==='signin'?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label><button className="primary-btn auth-submit" disabled={busy}>{busy?'Please wait…':mode==='signin'?'Sign in':'Create account'} <ArrowRight size={16}/></button></form>{error&&<p className="auth-error">{error}</p>}{message&&<p className="auth-success">{message}</p>}<p className="auth-switch">{mode==='signin'?'New to TATTVA?':'Already have an account?'} <button onClick={()=>{setMode(mode==='signin'?'signup':'signin');setError('');setMessage('')}}>{mode==='signin'?'Create an account':'Sign in'}</button></p></>}</section></div>
}
