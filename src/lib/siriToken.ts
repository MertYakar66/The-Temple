import { doc, getDoc, runTransaction } from 'firebase/firestore';
import { db } from './firebase';

export interface SiriConfig { token: string; createdAt: string; timezone?: string }
export async function loadSiriConfig(uid: string): Promise<SiriConfig | null> {
  const snap = await getDoc(doc(db, 'users', uid, 'data', 'siriConfig'));
  return snap.exists() ? snap.data() as SiriConfig : null;
}
export async function generateSiriToken(uid: string, timezone = Intl.DateTimeFormat().resolvedOptions().timeZone): Promise<SiriConfig> {
  new Intl.DateTimeFormat('en', { timeZone: timezone }).format();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const token = hex.match(/.{8}/g)!.join('-');
  const config = { token, timezone, createdAt: new Date().toISOString() };
  const ref = doc(db, 'users', uid, 'data', 'siriConfig');
  await runTransaction(db, async (tx) => {
    const old = (await tx.get(ref)).data();
    const oldRef = old?.token ? doc(db, 'siriTokens', old.token) : null;
    const oldIndex = oldRef ? await tx.get(oldRef) : null;
    if (oldRef && oldIndex?.exists()) tx.delete(oldRef);
    tx.set(ref, config);
    tx.set(doc(db, 'siriTokens', token), { userId: uid, createdAt: config.createdAt });
  });
  return config;
}
export async function revokeSiriToken(uid: string): Promise<void> {
  const ref = doc(db, 'users', uid, 'data', 'siriConfig');
  await runTransaction(db, async (tx) => {
    const config = (await tx.get(ref)).data();
    const oldRef = config?.token ? doc(db, 'siriTokens', config.token) : null;
    const oldIndex = oldRef ? await tx.get(oldRef) : null;
    if (oldRef && oldIndex?.exists()) tx.delete(oldRef);
    tx.delete(ref);
  });
}
