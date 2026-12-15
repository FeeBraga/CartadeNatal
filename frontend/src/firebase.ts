import { initializeApp } from 'firebase/app'
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth'
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore'

export type ColorId =
  | 'red'
  | 'gold'
  | 'green'
  | 'blue'
  | 'purple'
  | 'pink'
  | 'white'
  | 'silver'
  | 'orange'
  | 'teal'

export type User = {
  id: string
  display_name: string
  email: string
}

export type Letter = {
  id: string
  color: ColorId
  position_x: number
  position_y: number
  is_locked: boolean
  sender_name?: string
  message?: string
}

export type Tree = {
  id: string
  slug: string
  display_name: string
  owner_name: string
  next_release_at: string
  letters: Letter[]
}

export type OwnerTree = {
  tree: Tree
  total_letters: number
  participants: number
  color_counts: Record<ColorId, number>
  share_path: string
}

export function firebaseErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return 'Não foi possível concluir esta ação.'
  const code = 'code' in error && typeof error.code === 'string' ? error.code : ''
  const messages: Record<string, string> = {
    'auth/email-already-in-use': 'Este e-mail já possui uma conta. Entre na sua árvore.',
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/invalid-email': 'Informe um endereço de e-mail válido.',
    'auth/network-request-failed': 'Sem conexão no momento. Verifique a internet e tente novamente.',
    'auth/weak-password': 'Escolha uma senha mais forte.',
    'permission-denied': 'O Firebase recusou esta ação. Confira se as regras foram publicadas e tente novamente.',
    'firestore/permission-denied': 'O Firebase recusou esta ação. Confira as regras publicadas e tente novamente.',
  }
  if (messages[code]) return messages[code]
  return error.message
    .replace(/\s*\((?:auth|functions|firestore)\/[^)]+\)$/, '')
    .replace(/^Firebase: Error \((?:auth|functions|firestore)\/[^)]+\)\.?$/, 'Não foi possível concluir esta ação.')
}

type FirebaseServices = {
  auth: ReturnType<typeof getAuth>
  db: ReturnType<typeof getFirestore>
}

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const isFirebaseConfigured = Object.values(config).every(Boolean)

let services: FirebaseServices | null = null

if (isFirebaseConfigured) {
  const app = initializeApp(config)
  services = {
    auth: getAuth(app),
    db: getFirestore(app),
  }
}

function requireServices(): FirebaseServices {
  if (!services) {
    throw new Error('Configure as variáveis do Firebase no arquivo frontend/.env para ativar o site.')
  }
  return services
}

export function watchAuth(
  onUser: (user: User | null) => void,
  onError: (error: Error) => void,
): (() => void) | null {
  if (!services) return null
  return onAuthStateChanged(
    services.auth,
    (firebaseUser) => onUser(firebaseUser ? mapUser(firebaseUser) : null),
    onError,
  )
}

function mapUser(user: FirebaseUser): User {
  return {
    id: user.uid,
    display_name: user.displayName ?? '',
    email: user.email ?? '',
  }
}

function nextChristmasRelease(now = new Date()): Date {
  let year = now.getUTCFullYear()
  let release = new Date(Date.UTC(year, 11, 25, 3))
  if (now.getTime() >= release.getTime()) {
    year += 1
    release = new Date(Date.UTC(year, 11, 25, 3))
  }
  return release
}

function makeTreeSlug(displayName: string): string {
  const prefix = displayName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'arvore'
  return `${prefix}-${crypto.randomUUID().replaceAll('-', '').slice(0, 18)}`
}

async function ensureTree(user: FirebaseUser, displayName: string): Promise<void> {
  const { db } = requireServices()
  const userRef = doc(db, 'users', user.uid)
  const userSnapshot = await getDoc(userRef)
  if (userSnapshot.exists()) {
    const slug = userSnapshot.data().treeSlug
    if (typeof slug !== 'string' || !(await getDoc(doc(db, 'trees', slug))).exists()) {
      throw new Error('Não foi possível encontrar sua árvore. Entre em contato com o suporte.')
    }
    return
  }

  const cleanName = displayName.trim()
  if (!cleanName || cleanName.length > 60) {
    throw new Error('Informe um nome com até 60 caracteres.')
  }

  const slug = makeTreeSlug(cleanName)
  const batch = writeBatch(db)
  batch.set(userRef, { treeSlug: slug, displayName: cleanName })
  batch.set(doc(db, 'trees', slug), {
    ownerUid: user.uid,
    ownerName: cleanName,
    displayName: `Árvore de ${cleanName}`,
    createdAt: serverTimestamp(),
  })
  await batch.commit()
}

export async function registerAccount(
  displayName: string,
  email: string,
  password: string,
): Promise<User> {
  const { auth } = requireServices()
  const cleanName = displayName.trim()
  const credential = await createUserWithEmailAndPassword(auth, email, password)
  await updateProfile(credential.user, { displayName: cleanName })
  await ensureTree(credential.user, cleanName)
  return mapUser(credential.user)
}

export async function loginAccount(email: string, password: string): Promise<User> {
  const { auth } = requireServices()
  const credential = await signInWithEmailAndPassword(auth, email, password)
  await ensureTree(credential.user, credential.user.displayName ?? 'Minha árvore')
  return mapUser(credential.user)
}

export async function logoutAccount(): Promise<void> {
  await signOut(requireServices().auth)
}

function mapPublicLetter(snapshot: { id: string; data: () => Record<string, unknown> }): Letter {
  const data = snapshot.data()
  return {
    id: snapshot.id,
    color: data.color as ColorId,
    position_x: Number(data.positionX),
    position_y: Number(data.positionY),
    is_locked: true,
    sender_name: typeof data.senderName === 'string' ? data.senderName : undefined,
  }
}

export async function getPublicTree(slug: string): Promise<Tree | null> {
  const { db } = requireServices()
  const snapshot = await getDoc(doc(db, 'trees', slug))
  if (!snapshot.exists()) return null

  const treeData = snapshot.data()
  const lettersSnapshot = await getDocs(collection(db, 'trees', slug, 'publicLetters'))

  return {
    id: snapshot.id,
    slug,
    display_name: String(treeData.displayName),
    owner_name: String(treeData.ownerName),
    next_release_at: nextChristmasRelease().toISOString(),
    letters: lettersSnapshot.docs.map(mapPublicLetter),
  }
}

function positionCandidates(): Array<{ x: number; y: number }> {
  const candidates: Array<{ x: number; y: number }> = []
  for (let y = 16; y <= 84; y += 7) {
    const halfWidth = Math.min(39, 8 + (y - 16) * 0.45)
    for (let x = 50 - halfWidth; x <= 50 + halfWidth; x += 8.5) {
      candidates.push({
        x: Math.round(x * 100) / 100,
        y: Math.round(y * 100) / 100,
      })
    }
  }
  return candidates
}

function nextLetterPosition(existing: Array<{ x: number; y: number }>): { x: number; y: number } {
  const candidates = positionCandidates()
  if (existing.length === 0) {
    return candidates.reduce((best, point) =>
      Math.abs(point.x - 50) + Math.abs(point.y - 50) <
      Math.abs(best.x - 50) + Math.abs(best.y - 50) ? point : best,
    )
  }
  return candidates.reduce((best, point) => {
    const separation = (candidate: { x: number; y: number }) => Math.min(
      ...existing.map((placed) => Math.hypot(candidate.x - placed.x, candidate.y - placed.y)),
    )
    const difference = separation(point) - separation(best)
    if (difference !== 0) return difference > 0 ? point : best
    const centerDistance = (candidate: { x: number; y: number }) =>
      Math.abs(candidate.x - 50) + Math.abs(candidate.y - 50)
    return centerDistance(point) < centerDistance(best) ? point : best
  })
}

export async function submitLetter(
  slug: string,
  letter: { senderName: string; message: string; color: ColorId; anonymous: boolean },
): Promise<Letter> {
  const { db } = requireServices()
  const cleanSender = letter.anonymous ? 'Anônimo' : letter.senderName.trim()
  const cleanMessage = letter.message.trim()
  if (!cleanSender || cleanSender.length > 60 || !cleanMessage || cleanMessage.length > 1200) {
    throw new Error('Confira seu nome e a mensagem (até 1.200 caracteres).')
  }

  const treeRef = doc(db, 'trees', slug)
  const tree = await getDoc(treeRef)
  if (!tree.exists()) throw new Error('Esta árvore não foi encontrada.')

  const existingLetters = await getDocs(collection(db, 'trees', slug, 'publicLetters'))
  const existingPositions = existingLetters.docs.map((snapshot) => ({
    x: Number(snapshot.data().positionX),
    y: Number(snapshot.data().positionY),
  }))
  const position = nextLetterPosition(existingPositions)
  const letterRef = doc(collection(db, 'trees', slug, 'letters'))
  const publicLetterRef = doc(db, 'trees', slug, 'publicLetters', letterRef.id)
  const batch = writeBatch(db)
  batch.set(letterRef, {
    senderName: cleanSender,
    anonymous: letter.anonymous,
    message: cleanMessage,
    color: letter.color,
    positionX: position.x,
    positionY: position.y,
    releaseAt: Timestamp.fromDate(nextChristmasRelease()),
    createdAt: serverTimestamp(),
  })
  batch.set(publicLetterRef, {
    color: letter.color,
    positionX: position.x,
    positionY: position.y,
    ...(letter.anonymous ? {} : { senderName: cleanSender }),
  })
  await batch.commit()

  return {
    id: letterRef.id,
    color: letter.color,
    position_x: position.x,
    position_y: position.y,
    is_locked: true,
    ...(letter.anonymous ? {} : { sender_name: cleanSender }),
  }
}

export async function getOwnerTree(): Promise<OwnerTree> {
  const { auth, db } = requireServices()
  const user = auth.currentUser
  if (!user) throw new Error('Entre na sua conta para continuar.')

  const userSnapshot = await getDoc(doc(db, 'users', user.uid))
  const slug = userSnapshot.data()?.treeSlug
  if (typeof slug !== 'string') throw new Error('Sua árvore ainda não foi criada.')

  const treeRef = doc(db, 'trees', slug)
  const [treeSnapshot, publicLettersSnapshot] = await Promise.all([
    getDoc(treeRef),
    getDocs(collection(db, 'trees', slug, 'publicLetters')),
  ])
  if (!treeSnapshot.exists() || treeSnapshot.data().ownerUid !== user.uid) {
    throw new Error('Esta árvore não pertence à sua conta.')
  }

  const colorCounts: Record<ColorId, number> = {
    red: 0,
    gold: 0,
    green: 0,
    blue: 0,
    purple: 0,
    pink: 0,
    white: 0,
    silver: 0,
    orange: 0,
    teal: 0,
  }

  const letters = await Promise.all(publicLettersSnapshot.docs.map(async (snapshot) => {
    const letter = mapPublicLetter(snapshot)
    colorCounts[letter.color] += 1
    try {
      const privateSnapshot = await getDoc(doc(treeRef, 'letters', letter.id))
      if (!privateSnapshot.exists()) throw new Error('Uma cartinha da árvore está inconsistente.')
      const privateData = privateSnapshot.data()
      return {
        ...letter,
        is_locked: false,
        sender_name: privateData.anonymous === true ? 'Anônimo' : String(privateData.senderName),
        message: String(privateData.message),
      }
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'permission-denied'
      ) {
        return letter
      }
      throw error
    }
  }))

  return {
    tree: {
      id: slug,
      slug,
      display_name: String(treeSnapshot.data().displayName),
      owner_name: String(treeSnapshot.data().ownerName),
      next_release_at: nextChristmasRelease().toISOString(),
      letters,
    },
    total_letters: letters.length,
    participants: letters.length,
    color_counts: colorCounts,
    share_path: `/arvore/${encodeURIComponent(slug)}`,
  }
}
