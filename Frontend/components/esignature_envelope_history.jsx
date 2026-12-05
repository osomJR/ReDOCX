"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchReDOCXDownload } from "@/lib/direct_download_client";
import { normalizeAnalyzerArtifactUrl } from "@/lib/api_client";
export default function ESignatureEnvelopeHistory({ language="en", refreshVersion=0 }) {
  const fr=language==="fr";
  const [items,setItems]=useState([]),[offset,setOffset]=useState(0),[more,setMore]=useState(false);
  const [opened,setOpened]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const operation=useRef(false), requestSequence=useRef(0);
  const load=useCallback(async (start=0) => {
    const sequence=++requestSequence.current;
    try {
      const res=await fetch(`/api/sign/manage?offset=${start}`,{cache:"no-store"});
      const data=await res.json(); if(!res.ok)throw new Error();
      if(sequence!==requestSequence.current)return;
      setItems(data.envelopes||[]);setMore(Boolean(data.has_more));setOffset(start);
    } catch { if(sequence===requestSequence.current)setMessage(fr?"Impossible de charger les enveloppes.":"Could not load signing envelopes."); }
  },[fr]);
  useEffect(()=>{if(opened)void load(0);},[opened,refreshVersion,load]);
  async function action(item,operationName,email) {
    if(operation.current)return;
    if(operationName==="void" && !window.confirm(fr?"Annuler définitivement cette demande ?":"Permanently cancel this signing request?"))return;
    operation.current=true;setBusy(true);setMessage("");
    try {
      const res=await fetch("/api/sign/manage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({envelope_id:item.envelope_id,operation:operationName,recipient_email:email}),cache:"no-store"});
      const data=await res.json();if(!res.ok)throw new Error(data?.detail?.message||data?.error?.message||"Request failed");
      setMessage(operationName==="void"?(fr?"Demande annulée.":"Signing request cancelled."):(fr?"Notification mise en file d’attente.":"Notification queued for delivery."));await load(offset);
    } catch(e) {setMessage(e.message|| (fr?"Échec de la demande.":"Request failed."));}
    finally{operation.current=false;setBusy(false);}
  }
  async function download(url,name){
    if(operation.current)return;operation.current=true;setBusy(true);setMessage("");
    try{const res=await fetchReDOCXDownload(normalizeAnalyzerArtifactUrl(url));if(!res.ok)throw new Error();const link=document.createElement("a");const object=URL.createObjectURL(await res.blob());link.href=object;link.download=name;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(object),1000);}catch{setMessage(fr?"Téléchargement indisponible.":"Download unavailable.");}finally{operation.current=false;setBusy(false);}
  }
  const statusLabel=s=>({draft:fr?"Brouillon":"Draft",sent:fr?"Envoyée":"Sent",viewed:fr?"Consultée":"Viewed",partially_signed:fr?"Partiellement signée":"Partially signed",completed:fr?"Terminée":"Completed",voided:fr?"Annulée":"Cancelled",expired:fr?"Expirée":"Expired",signed:fr?"Signé":"Signed",pending:fr?"En attente":"Pending",queued:fr?"En file d’attente":"Queued",retry:fr?"Nouvelle tentative prévue":"Retry scheduled",accepted:fr?"Accepté par le fournisseur":"Accepted by provider",failed:fr?"Échec":"Failed",sending:fr?"Envoi":"Sending",cancelled:fr?"Annulée":"Cancelled"}[s]||s);
  return <section className="mb-6 rounded-3xl border app-surface-strong p-5">
    <button type="button" onClick={()=>setOpened(v=>!v)} aria-expanded={opened} className="font-semibold app-text">{fr?"Mes enveloppes de signature":"My signing envelopes"} {opened?"−":"+"}</button>
    {opened&&<div className="mt-4 space-y-3">
      <button type="button" onClick={()=>load(offset)} className="underline text-sm" disabled={busy}>{fr?"Actualiser":"Refresh"}</button>
      {message&&<p role="status" className="text-sm app-text-muted">{message}</p>}
      {!items.length&&<p className="text-sm app-text-muted">{fr?"Aucune enveloppe à afficher.":"No envelopes to display."}</p>}
      {items.map(item=>{const expired=item.expires_at_iso&&Date.parse(item.expires_at_iso)<=Date.now();const active=["sent","viewed","partially_signed"].includes(item.status)&&!expired;return <article key={item.envelope_id} className="rounded-xl border app-surface p-3 space-y-2">
        <div className="font-medium break-words">{item.documents.map(d=>d.filename).join(", ")||item.envelope_id}</div>
        <div className="text-xs app-text-muted">{statusLabel(expired&&["sent","viewed","partially_signed"].includes(item.status)?"expired":item.status)} · {item.envelope_id}</div>
        {item.recipients.map(r=>{const purpose=item.status==="completed"?"complete":"sign";const n=item.notifications.find(n=>n.recipient_email===r.email&&n.purpose===purpose);return <div key={r.email} className="text-sm break-words"><span>{r.name} ({r.email}) — {statusLabel(r.status)}{n?` · ${statusLabel(n.status)}`:""}</span>{active&&["sent","viewed"].includes(r.status)&&<button type="button" className="ml-2 underline" disabled={busy} onClick={()=>action(item,"resend",r.email)}>{fr?"Renvoyer":"Resend"}</button>}{item.status==="completed"&&<button type="button" className="ml-2 underline" disabled={busy} onClick={()=>action(item,"completion_link",r.email)}>{fr?"Renvoyer le lien final":"Resend completion link"}</button>}</div>})}
        {item.status==="completed"&&item.owner_email&&!item.recipients.some(r=>r.email.toLowerCase()===item.owner_email.toLowerCase())&&<button type="button" disabled={busy} className="text-sm underline" onClick={()=>action(item,"completion_link",item.owner_email)}>{fr?"Me renvoyer le lien final":"Resend my completion link"}</button>}
        {item.status==="completed"&&<div className="flex flex-wrap gap-3 text-sm">{item.documents.filter(d=>d.download_url).map(d=><button type="button" key={d.document_id} disabled={busy} className="underline" onClick={()=>download(d.download_url,d.filename)}>{d.filename}</button>)}{item.certificate_url&&<button type="button" disabled={busy} className="underline" onClick={()=>download(item.certificate_url,"certificate.pdf")}>{fr?"Certificat":"Certificate"}</button>}{item.bundle_url&&<button type="button" disabled={busy} className="underline" onClick={()=>download(item.bundle_url,"signed-envelope.zip")}>ZIP</button>}</div>}
        {(active||item.status==="draft")&&<button type="button" disabled={busy} className="text-sm underline" onClick={()=>action(item,"void")}>{fr?"Annuler la demande":"Cancel signing request"}</button>}
      </article>})}
      <div className="flex gap-4 text-sm">{offset>0&&<button type="button" onClick={()=>load(Math.max(0,offset-25))}>{fr?"Précédent":"Previous"}</button>}{more&&<button type="button" onClick={()=>load(offset+25)}>{fr?"Suivant":"Next"}</button>}</div>
    </div>}
  </section>;
}
