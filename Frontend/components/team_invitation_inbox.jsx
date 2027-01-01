"use client";
import {useEffect,useRef,useState,useCallback} from "react";
import {getAccessToken} from "@/lib/api_client";
import {useAccount} from "@/components/account_provider";
import {useLanguage} from "@/components/language_provider";

const copy={en:{title:"Team invitation",accept:"Accept",deny:"Decline",error:"Could not update your invitation. Please retry.",more:"Pending invitations"},fr:{title:"Invitation d’équipe",accept:"Accepter",deny:"Refuser",error:"Impossible de mettre à jour votre invitation. Réessayez.",more:"Invitations en attente"}};
async function request(path,options={}) {
  const token=await getAccessToken();
  const response=await fetch(path,{...options,credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json",Authorization:`Bearer ${token}`,...options.headers}});
  if(!response.ok) throw new Error(`Invitation request failed (${response.status})`);
  return response.json();
}
function Inbox({userId}){
  const {language}=useLanguage();const {reloadAccount}=useAccount();const t=copy[language]||copy.en;
  const [items,setItems]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const generation=useRef(0),controller=useRef(null),alive=useRef(false),responding=useRef(false),receipts=useRef(new Set());
  const refresh=useCallback(async()=>{
    if(!alive.current||responding.current)return;
    const version=++generation.current;controller.current?.abort();const next=new AbortController();controller.current=next;
    try{const data=await request("/api/organizations/me",{signal:next.signal});
      if(alive.current&&version===generation.current)setItems((data.invitations||[]).filter(i=>i.member?.status==="invited"&&["business","enterprise"].includes(i.subscription?.plan)));
    }catch(e){if(alive.current&&version===generation.current&&e.name!=="AbortError")setError(copy.en.error);}
  },[]);
  useEffect(()=>{
    alive.current=true;
    try{window.sessionStorage.removeItem(`redocx:team-invitations:v1:${userId}`);}catch{}
    // Healthy account sockets carry invitation events. Keep the short fallback
    // when unavailable and a slower reconciliation poll when connected.
    let pollTimer, hintTimer, connected=false;
    const invalidate = () => { generation.current++; };
    function visible() {
      return document.visibilityState==="visible" && navigator.onLine!==false;
    }
    function schedule() {
      window.clearTimeout(pollTimer);
      const delay=(connected ? 120000 : 15000)*(0.9+Math.random()*0.2);
      pollTimer=window.setTimeout(()=>{
        if(visible()) void refresh();
        schedule();
      },delay);
    }
    function hint(event) {
      if (event?.type==="team-invitation-realtime-event") {
        if (event.detail?.type==="account.realtime.connected") connected=true;
        if (event.detail?.type==="account.realtime.disconnected") connected=false;
      }
      schedule();
      if (!visible()) return;
      // One refresh per burst, including the last event while a read is in flight.
      if (hintTimer!==undefined) return;
      hintTimer=window.setTimeout(()=>{
        hintTimer=undefined;
        if(visible()) void refresh();
      },150);
    }
    // Schedule the initial read through the same coalescer as foreground events.
    hint();
    window.addEventListener("focus",hint);
    window.addEventListener("online",hint);
    document.addEventListener("visibilitychange",hint);
    window.addEventListener("team-invitation-realtime-event",hint);
    return()=>{
      alive.current=false;
      // A late response is ignored even if the user has already remounted.
      invalidate();
      controller.current?.abort();
      window.clearTimeout(pollTimer);
      window.clearTimeout(hintTimer);
      window.removeEventListener("focus",hint);
      window.removeEventListener("online",hint);
      document.removeEventListener("visibilitychange",hint);
      window.removeEventListener("team-invitation-realtime-event",hint);
    };
  },[refresh,userId]);
  const invitation=items[0];
  const receiptKey=invitation?`${invitation.invitation_id}:${invitation.invited_at}`:"";
  useEffect(()=>{
    if(!invitation?.invitation_id||!invitation.invited_at||!receiptKey||receipts.current.has(receiptKey))return;
    if(document.visibilityState!=="visible")return;
    receipts.current.add(receiptKey);
    void request(`/api/organizations/${invitation.id}/invitations/receipt`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({invitation_id:invitation.invitation_id,invited_at:invitation.invited_at})}).catch(()=>receipts.current.delete(receiptKey));
  },[invitation,receiptKey]);
  async function respond(action){
    if(!invitation||responding.current)return;responding.current=true;setBusy(true);setError("");generation.current++;controller.current?.abort();
    try{await request(`/api/organizations/${invitation.id}/invitations/${action}`,{method:"POST"});if(alive.current)setItems(current=>current.filter(i=>i.id!==invitation.id));await reloadAccount?.({forceRefresh:true});}
    catch{if(alive.current)setError(t.error);}
    finally{responding.current=false;if(alive.current){setBusy(false);void refresh();}}
  }
  if(!invitation)return null;
  return <section role="status" aria-live="polite" className="fixed bottom-5 left-5 z-[90] w-[calc(100vw-2.5rem)] max-w-sm rounded-3xl border app-surface-strong p-5 shadow-2xl backdrop-blur">
    <p className="text-xs font-semibold uppercase app-text-soft">{t.title} · {items.length} {t.more}</p>
    <h2 className="mt-2 text-base font-semibold app-text">{invitation.name}</h2>
    <p className="text-sm app-text-muted capitalize">{invitation.subscription?.plan} · {invitation.member?.role}</p>
    {error?<p role="alert" className="mt-2 text-sm app-text">{error}</p>:null}
    <div className="mt-4 grid grid-cols-2 gap-2"><button type="button" disabled={busy} onClick={()=>void respond("deny")} className="rounded-2xl border app-surface px-4 py-2.5 text-sm app-text">{t.deny}</button><button type="button" disabled={busy} onClick={()=>void respond("accept")} className="rounded-2xl bg-[var(--app-button-bg)] px-4 py-2.5 text-sm text-[var(--app-button-text)]">{t.accept}</button></div>
  </section>;
}
export default function TeamInvitationInbox(){const {user,authChecked}=useAccount();return authChecked&&user?.id?<Inbox key={user.id} userId={user.id}/>:null;}
