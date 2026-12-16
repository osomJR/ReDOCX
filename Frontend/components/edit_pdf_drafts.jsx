"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MAX_BYTES = 96 * 1024 ** 2;
const EXPIRY = 24 * 60 * 60 * 1000;
const encoder = new TextEncoder();

async function database() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("redocx-edit-drafts", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("drafts");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function storeDraft(id, value) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("drafts", "readwrite");
      const store = tx.objectStore("drafts");
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      if (!id) {
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          if (Date.now() >= cursor.value.expires) cursor.delete();
          cursor.continue();
        };
      } else if (value === null) store.delete(id);
      else if (value) store.put(value, id);
      else {
        const req = store.get(id);
        req.onsuccess = () => { result = req.result; };
      }
    });
  } finally { db.close(); }
}

async function derive(passphrase, salt) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2", hash:"SHA-256", iterations:600000, salt},
    material, {name:"AES-GCM", length:256}, false, ["encrypt", "decrypt"]);
}

export async function sealDraft(session, items, output, language) {
  const blobs = [];
  const rows = items.map(item => {
    const row = {...item};
    for (const key of ["assetFile", "signatureImageFile"]) {
      if (item[key] instanceof File) {
        blobs.push(item[key]);
        row[key] = {name:item[key].name, type:item[key].type, size:item[key].size};
      }
    }
    if (item.kind === "add_signature") row.consentAccepted = false;
    return row;
  });
  const header = encoder.encode(JSON.stringify({rows, output, language}));
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, header.length);
  const packet = new Blob([size, header, ...blobs]);
  if (packet.size > MAX_BYTES) throw new Error("Draft too large");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encoder.encode(session.id)},
    session.key, await packet.arrayBuffer());
  return {data, iv, salt:session.salt, expires:Date.now() + EXPIRY};
}

export async function openDraft(session, record) {
  if (Date.now() >= record.expires || record.data.byteLength > MAX_BYTES + 16) throw new Error("Draft expired");
  const bytes = await crypto.subtle.decrypt({name:"AES-GCM",iv:record.iv,additionalData:encoder.encode(session.id)},
    session.key, record.data);
  let offset = new DataView(bytes).getUint32(0) + 4;
  const draft = JSON.parse(new TextDecoder().decode(bytes.slice(4,offset)));
  for (const item of draft.rows) {
    for (const key of ["assetFile", "signatureImageFile"]) {
      const meta = item[key];
      if (!meta) continue;
      item[key] = new File([bytes.slice(offset, offset + meta.size)],meta.name,{type:meta.type});
      offset += meta.size;
    }
  }
  if (offset !== bytes.byteLength) throw new Error("Incomplete recovery");
  return draft;
}

// IndexedDB holds only ciphertext. The user must reopen the same original
// and supply the passphrase again after an account change, refresh or crash.
export default function EditPdfDrafts({file, owner, items, output, language, onRestore, copy, disabled}) {
  const [session,setSession] = useState(null);
  const [status,setStatus] = useState("");
  const [pending,setPending] = useState(false);
  const pass = useRef(null);
  const generation = useRef(0);
  // Invalidate work from a previous effect before it can save or update status.
  const invalidate = useCallback(() => { generation.current += 1; }, []);
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    void storeDraft().catch(() => {});
    return invalidate;
  }, [invalidate]);
  useEffect(() => {
    if (!session) return;
    const version = ++generation.current;
    const timer = setTimeout(() => {
      writes.current = writes.current.catch(() => {}).then(async () => {
        const record = await sealDraft(session, items, output, language);
        if (version !== generation.current) return;
        await storeDraft(session.id,record);
        if (version === generation.current) setStatus(copy.saved);
      }).catch(() => { if (version === generation.current) setStatus(copy.draftFailed); });
    }, 700);
    return () => { clearTimeout(timer); invalidate(); };
  }, [session, items, output, language, copy, invalidate]);
  async function unlock() {
    const phrase = pass.current.value;
    pass.current.value = "";
    if (phrase.length < 12) { setStatus(copy.pass); return; }
    setPending(true);
    const version = ++generation.current;
    try {
      const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      const id = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
        await new Blob([encoder.encode(owner),digest]).arrayBuffer())))
        .map(n=>n.toString(16).padStart(2,"0")).join("");
      const record = await storeDraft(id);
      const salt = record?.salt || crypto.getRandomValues(new Uint8Array(16));
      const active = {id,salt,key:await derive(phrase,salt)};
      if (record && record.expires > Date.now()) {
        const draft = await openDraft(active,record);
        if (version !== generation.current || !window.confirm(copy.restore)) return;
        onRestore(draft);
      }
      if (version === generation.current) { setSession(active); setStatus(copy.saving); }
    } catch { setStatus(copy.draftFailed); }
    finally { setPending(false); }
  }
  async function clear() {
    generation.current++;
    setPending(true);
    setSession(null);
    try { await writes.current; await storeDraft(session.id,null); setStatus(copy.cleared); }
    catch { setStatus(copy.draftFailed); }
    finally { setPending(false); }
  }
  return <details className="mt-3 rounded-xl border p-3 text-sm">
    <summary className="cursor-pointer font-medium">{copy.drafts}</summary>
    <p className="my-2">{copy.draftInfo}</p>
    {!session && <input ref={pass} type="password" autoComplete="new-password" minLength={12} maxLength={256}
      placeholder={copy.pass} aria-label={copy.pass} disabled={disabled || pending}
      onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void unlock();}}}
      className="mr-2 rounded-lg border app-surface px-3 py-2" />}
    <button type="button" disabled={disabled || pending} onClick={session ? clear : unlock}
      className="rounded-lg border px-3 py-2">{session ? copy.deleteDraft : copy.unlock}</button>
    <span className="ml-2" role="status">{pending ? copy.saving : status}</span>
  </details>;
}

