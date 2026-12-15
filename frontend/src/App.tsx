import { type CSSProperties, type FormEvent, useEffect, useMemo, useState } from 'react'
import './App.css'
import {
  getOwnerTree,
  getPublicTree,
  firebaseErrorMessage,
  isFirebaseConfigured,
  loginAccount,
  logoutAccount,
  registerAccount,
  submitLetter,
  watchAuth,
  type ColorId,
  type Letter,
  type OwnerTree,
  type Tree,
  type User,
} from './firebase'

type Route = { kind: 'home' } | { kind: 'dashboard' } | { kind: 'share'; slug: string }
type CSSVariables = CSSProperties & { [key: `--${string}`]: string | number }

const colors: { id: ColorId; name: string; hex: string }[] = [
  { id: 'red', name: 'Vermelho', hex: '#e65b61' },
  { id: 'gold', name: 'Dourado', hex: '#eab95b' },
  { id: 'green', name: 'Verde', hex: '#60a47d' },
  { id: 'blue', name: 'Azul', hex: '#6f9fd2' },
  { id: 'purple', name: 'Roxo', hex: '#a58bd0' },
  { id: 'pink', name: 'Rosa', hex: '#df8fb0' },
  { id: 'white', name: 'Branco', hex: '#f0e9d8' },
  { id: 'silver', name: 'Prata', hex: '#aab6c5' },
  { id: 'orange', name: 'Laranja', hex: '#e89052' },
  { id: 'teal', name: 'Turquesa', hex: '#57b7b0' },
]

function routeFromPath(path: string): Route {
  const treeMatch = path.match(/^\/arvore\/([^/]+)\/?$/)
  if (treeMatch) return { kind: 'share', slug: decodeURIComponent(treeMatch[1]) }
  if (path === '/painel' || path === '/painel/') return { kind: 'dashboard' }
  return { kind: 'home' }
}

function App() {
  const [route, setRoute] = useState<Route>(() => routeFromPath(window.location.pathname))
  const [user, setUser] = useState<User | null>(null)
  const [tree, setTree] = useState<Tree | null>(null)
  const [ownerTree, setOwnerTree] = useState<OwnerTree | null>(null)
  const [authLoading, setAuthLoading] = useState(isFirebaseConfigured)
  const [loadedRouteKey, setLoadedRouteKey] = useState<string | null>(null)
  const [modal, setModal] = useState<'auth' | 'letter' | null>(null)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register')
  const [toast, setToast] = useState(
    isFirebaseConfigured ? '' : 'Configure o Firebase para ativar o cadastro e o envio de cartas.',
  )
  const [activeLetter, setActiveLetter] = useState<Letter | null>(null)
  const [anonymousSender, setAnonymousSender] = useState(false)
  const [sending, setSending] = useState(false)
  const [flight, setFlight] = useState<Letter | null>(null)

  const isOwner = route.kind === 'dashboard'
  const routeKey = route.kind === 'dashboard'
    ? 'dashboard'
    : route.kind === 'share'
      ? `share:${route.slug}`
      : 'home'
  const routeIsLoaded = loadedRouteKey === routeKey
  const loading = authLoading || (route.kind !== 'home' && !routeIsLoaded)
  const visibleTree = !routeIsLoaded
    ? null
    : isOwner
      ? ownerTree?.tree ?? null
      : tree
  const lockedCount = useMemo(
    () => visibleTree?.letters.filter((letter) => letter.is_locked).length ?? 0,
    [visibleTree],
  )
  const releaseAt = visibleTree?.next_release_at

  useEffect(() => {
    const onPopState = () => {
      setLoadedRouteKey(null)
      setRoute(routeFromPath(window.location.pathname))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    const unsubscribe = watchAuth(
      (result) => {
        setUser(result)
        setAuthLoading(false)
      },
      (error) => {
        setToast(firebaseErrorMessage(error))
        setAuthLoading(false)
      },
    )
    return () => {
      unsubscribe?.()
    }
  }, [])

  useEffect(() => {
    let current = true
    if (route.kind === 'home') {
      return () => {
        current = false
      }
    }

    if (route.kind === 'dashboard' && authLoading) {
      return () => {
        current = false
      }
    }
    if (route.kind === 'dashboard' && !user) {
      const promptTimer = window.setTimeout(() => {
        if (!current) return
        setToast('Entre na sua conta para abrir o painel da sua árvore.')
        setAuthMode('login')
        setModal('auth')
        setLoadedRouteKey(routeKey)
      }, 0)
      return () => {
        current = false
        window.clearTimeout(promptTimer)
      }
    }

    const load = route.kind === 'dashboard'
      ? getOwnerTree().then((result) => {
          if (current) setOwnerTree(result)
        })
      : getPublicTree(route.slug).then((result) => {
          if (current) setTree(result)
          if (!result) throw new Error('Esta árvore não foi encontrada.')
        })

    load
      .catch((error: Error) => {
        if (!current) return
        setToast(firebaseErrorMessage(error))
      })
      .finally(() => {
        if (current) setLoadedRouteKey(routeKey)
      })
    return () => {
      current = false
    }
  }, [authLoading, route, routeKey, user])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 4200)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!isOwner || !releaseAt || lockedCount === 0) return
    let timer: number
    let cancelled = false
    const refreshAtRelease = async () => {
      try {
        const latest = await getOwnerTree()
        if (cancelled) return
        setOwnerTree(latest)
        if (latest.tree.letters.some((letter) => letter.is_locked)) {
          timer = window.setTimeout(refreshAtRelease, 30_000)
        }
      } catch (error) {
        if (cancelled) return
        setToast(firebaseErrorMessage(error))
        timer = window.setTimeout(refreshAtRelease, 30_000)
      }
    }
    const delay = Math.max(1_000, Date.parse(releaseAt) - Date.now() + 1_000)
    timer = window.setTimeout(refreshAtRelease, delay)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [isOwner, lockedCount, releaseAt])

  function navigate(path: string) {
    window.history.pushState({}, '', path)
    setLoadedRouteKey(null)
    setRoute(routeFromPath(path))
    setModal(null)
    setActiveLetter(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const isRegister = authMode === 'register'
    try {
      const email = String(form.get('email') ?? '')
      const password = String(form.get('password') ?? '')
      const result = isRegister
        ? await registerAccount(String(form.get('display_name') ?? ''), email, password)
        : await loginAccount(email, password)
      setUser(result)
      setModal(null)
      setToast(isRegister ? 'Sua árvore está pronta para florescer.' : 'Que bom ter você de volta.')
      navigate('/painel')
    } catch (error) {
      setToast(firebaseErrorMessage(error))
    }
  }

  async function handleLogout() {
    try {
      await logoutAccount()
      setUser(null)
      setOwnerTree(null)
      navigate('/')
      setToast('Você saiu da sua conta.')
    } catch (error) {
      setToast(firebaseErrorMessage(error))
    }
  }

  async function handleLetter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (route.kind !== 'share' || sending) return
    const form = new FormData(event.currentTarget)
    const chosenColor = String(form.get('color')) as ColorId
    const isAnonymous = form.get('anonymous') === 'on'
    setSending(true)
    try {
      const created = await submitLetter(route.slug, {
        senderName: isAnonymous ? 'Anônimo' : String(form.get('sender_name') ?? ''),
        message: String(form.get('message') ?? ''),
        color: chosenColor,
        anonymous: isAnonymous,
      })
      setModal(null)
      setAnonymousSender(false)
      setToast('Sua cartinha agora faz parte desta árvore! ❤️')
      setFlight(created)
      window.setTimeout(() => setFlight(null), 3000)
      try {
        setTree(await getPublicTree(route.slug))
      } catch (error) {
        setToast(firebaseErrorMessage(error))
      }
    } catch (error) {
      setToast((error as Error).message)
    } finally {
      setSending(false)
    }
  }

  async function copyShareLink() {
    if (!ownerTree) return
    try {
      await navigator.clipboard.writeText(new URL(ownerTree.share_path, window.location.origin).toString())
      setToast('Link copiado. Agora é só compartilhar. ❤️')
    } catch {
      setToast('Não foi possível copiar. Selecione e copie o link manualmente.')
    }
  }

  function handleLetterClick(letter: Letter) {
    if (letter.is_locked) {
      setToast(letter.sender_name
        ? `${letter.sender_name} deixou uma cartinha. A mensagem só abre no Natal. ❤️`
        : 'Uma pessoa especial deixou uma cartinha. A mensagem só abre no Natal. ❤️')
      return
    }
    if (!isOwner) {
      setToast('Esta cartinha está fechada. Ela será aberta no tempo certo. ❤️')
      return
    }
    setActiveLetter(letter)
  }

  const pageTitle = isOwner
    ? 'Seu jardim de palavras'
    : route.kind === 'share' && visibleTree
      ? `Uma cartinha para ${visibleTree.owner_name}`
      : 'Cartas que florescem'

  return (
    <main className="app-shell">
      <div className="night-sky" aria-hidden="true">
        <div className="stars" />
        <div className="snowfall">
          {Array.from({ length: 28 }, (_, index) => (
            <i
              key={index}
              style={{
                '--snow-x': `${(index * 37 + 11) % 100}%`,
                '--snow-delay': `${(index * 0.71) % 14}s`,
                '--snow-speed': `${9 + (index % 8) * 1.7}s`,
                '--snow-size': `${2 + (index % 3)}px`,
              } as CSSVariables}
            />
          ))}
        </div>
      </div>

      <header className="site-header">
        <button className="brand" onClick={() => navigate('/')} aria-label="Ir para o início">
          <span className="brand-mark" aria-hidden="true">✦</span>
          <span>cartas <em>que</em> florescem</span>
        </button>
        <div className="header-actions">
          {user ? (
            <>
              {!isOwner && (
                <button className="text-button" onClick={() => navigate('/painel')}>Minha árvore</button>
              )}
              <button className="quiet-button" onClick={handleLogout}>Sair</button>
            </>
          ) : (
            <>
              <button
                className="text-button"
                onClick={() => { setAuthMode('login'); setModal('auth') }}
              >
                Entrar
              </button>
              <button
                className="small-cta"
                onClick={() => { setAuthMode('register'); setModal('auth') }}
              >
                Criar minha árvore <span aria-hidden="true">↗</span>
              </button>
            </>
          )}
        </div>
      </header>

      {route.kind === 'home' ? (
        <section className="home-layout">
          <div className="intro-copy">
            <div className="eyebrow"><span /> UM NATAL FEITO DE PRESENÇA</div>
            <h1>Palavras que<br /><em>florescem</em> no Natal.</h1>
            <p className="intro-text">
              Crie uma árvore só sua. Convide quem você ama a deixar uma cartinha.
              No Natal, cada palavra vira um presente.
            </p>
            <button
              className="primary-cta"
              onClick={() => { setAuthMode('register'); setModal('auth') }}
            >
              Criar minha árvore <span aria-hidden="true">→</span>
            </button>
            <p className="signin-note">
              Já tem uma árvore?{' '}
              <button onClick={() => { setAuthMode('login'); setModal('auth') }}>Entre na sua conta</button>
            </p>
            <div className="promise-note">
              <span className="promise-icon" aria-hidden="true">✧</span>
              <span>As cartas ficam guardadas até a<br />meia-noite de Natal, no horário de Brasília.</span>
            </div>
          </div>
          <div className="hero-art">
            <TreeScene
              tree={null}
              onLetterClick={handleLetterClick}
              flight={flight}
            />
            <div className="hero-caption">
              <span className="caption-line" />
              <span>uma árvore, infinitas lembranças</span>
              <span className="caption-line" />
            </div>
          </div>
          <div className="home-bottom">
            <span>FÉ · AFETO · ESPERANÇA</span>
            <span className="bottom-heart">feito com carinho <b>♥</b></span>
          </div>
        </section>
      ) : (
        <section className={`tree-page ${isOwner ? 'owner-page' : 'guest-page'}`}>
          <div className="page-heading">
            <div className="eyebrow"><span /> {isOwner ? 'SEU CANTINHO DE NATAL' : 'UM PRESENTE EM PALAVRAS'}</div>
            <h1>{loading ? 'Preparando sua árvore…' : pageTitle}</h1>
            <p>
              {isOwner
                ? 'Cada cartinha é um pedacinho de carinho esperando a hora de florescer.'
                : 'Alguém especial preparou este cantinho para receber palavras de carinho.'}
            </p>
          </div>
          {loading ? (
            <div className="loading-tree" role="status">Acendendo as luzes da árvore…</div>
          ) : visibleTree ? (
            <>
              <TreeScene
                tree={visibleTree}
                onLetterClick={handleLetterClick}
                flight={flight}
              />
              {isOwner && ownerTree ? (
                <div className="owner-tools">
                  <div className="owner-stats">
                    <div><strong>{ownerTree.total_letters}</strong><span>cartinhas</span></div>
                    <div><strong>{ownerTree.participants}</strong><span>participações</span></div>
                  </div>
                  <button className="share-button" onClick={copyShareLink}>
                    <span aria-hidden="true">↗</span> Copiar link da árvore
                  </button>
                  <div className="color-summary">
                    <span>CORES QUE JÁ FLORESCERAM</span>
                    <div className="color-dots">
                      {colors.map((color) => (
                        <span
                          key={color.id}
                          className="summary-dot"
                          style={{ '--letter-color': color.hex } as CSSVariables}
                          title={`${color.name}: ${ownerTree.color_counts[color.id] ?? 0}`}
                        >
                          <i>{ownerTree.color_counts[color.id] ?? 0}</i>
                        </span>
                      ))}
                    </div>
                  </div>
                  {lockedCount > 0 && (
                    <>
                      <p className="locked-note">
                        <span aria-hidden="true">✧</span> {lockedCount} {lockedCount === 1 ? 'cartinha aguarda' : 'cartinhas aguardam'} o Natal para serem abertas.
                      </p>
                      <Countdown target={visibleTree.next_release_at} />
                    </>
                  )}
                  {ownerTree.total_letters > 0 && lockedCount === 0 && (
                    <p className="unlock-message">
                      Chegou o momento de abrir os presentes que não vieram em caixas, mas em palavras. Feliz Natal! ❤️
                    </p>
                  )}
                  {visibleTree.letters.some((letter) => !letter.is_locked) && (
                    <div className="letter-shelf">
                      <h2>Palavras que já floresceram</h2>
                      <p>Toque em uma cartinha aberta na árvore para ler com calma.</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="guest-invitation">
                  <p>Um gesto simples pode morar no coração por muito tempo.</p>
                  <button className="primary-cta" onClick={() => {
                    setAnonymousSender(false)
                    setModal('letter')
                  }}>
                    Escreva uma carta de Natal <span aria-hidden="true">♥</span>
                  </button>
                  <Countdown target={visibleTree.next_release_at} />
                </div>
              )}
            </>
          ) : (
            <div className="empty-tree">
              <span aria-hidden="true">✦</span>
              <h2>Não encontramos esta árvore</h2>
              <p>Confira o link que você recebeu e tente novamente.</p>
              <button className="text-button" onClick={() => navigate('/')}>Voltar ao início</button>
            </div>
          )}
          <footer className="tree-footer">“O amor é paciente, o amor é bondoso.” <span>1 Coríntios 13:4</span></footer>
        </section>
      )}

      {modal === 'auth' && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setModal(null)
        }}>
          <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <button className="dialog-close" onClick={() => setModal(null)} aria-label="Fechar">×</button>
            <span className="dialog-sparkle" aria-hidden="true">✧</span>
            <p className="eyebrow">UM LUGAR SÓ SEU</p>
            <h2 id="auth-title">{authMode === 'register' ? 'Sua árvore começa aqui.' : 'Que bom ter você de volta.'}</h2>
            <p className="dialog-copy">
              {authMode === 'register'
                ? 'Prepare um lugar para as palavras de quem você ama.'
                : 'Entre para cuidar das cartinhas da sua árvore.'}
            </p>
            <form className="form-stack" onSubmit={handleAuth}>
              {authMode === 'register' && (
                <label>
                  Seu nome
                  <input name="display_name" autoComplete="name" maxLength={60} required placeholder="Como podemos te chamar?" />
                </label>
              )}
              <label>
                E-mail
                <input name="email" type="email" autoComplete="email" maxLength={254} required placeholder="voce@email.com" />
              </label>
              <label>
                Senha
                <input name="password" type="password" autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} minLength={10} maxLength={128} required placeholder="Pelo menos 10 caracteres" />
              </label>
              <button className="primary-cta form-submit" type="submit">
                {authMode === 'register' ? 'Criar minha árvore' : 'Entrar'} <span aria-hidden="true">→</span>
              </button>
            </form>
            <p className="switch-auth">
              {authMode === 'register' ? 'Já tem uma árvore?' : 'Ainda não tem uma árvore?'}{' '}
              <button onClick={() => setAuthMode(authMode === 'register' ? 'login' : 'register')}>
                {authMode === 'register' ? 'Entrar' : 'Criar conta'}
              </button>
            </p>
          </section>
        </div>
      )}

      {modal === 'letter' && route.kind === 'share' && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setModal(null)
        }}>
          <section className="dialog-card letter-dialog" role="dialog" aria-modal="true" aria-labelledby="letter-title">
            <button className="dialog-close" onClick={() => setModal(null)} aria-label="Fechar">×</button>
            <span className="dialog-sparkle" aria-hidden="true">✧</span>
            <p className="eyebrow">UM PRESENTE EM PALAVRAS</p>
            <h2 id="letter-title">Escreva com o coração.</h2>
            <p className="dialog-copy">Ao clicar na cartinha, seu nome poderá ser visto. A mensagem fica fechada até o Natal.</p>
            <form className="form-stack" onSubmit={handleLetter}>
              <label className="anonymous-option">
                <input
                  type="checkbox"
                  name="anonymous"
                  checked={anonymousSender}
                  onChange={(event) => setAnonymousSender(event.currentTarget.checked)}
                />
                <span>Quero enviar sem mostrar meu nome</span>
              </label>
              {anonymousSender ? (
                <p className="anonymous-note">Seu nome não será mostrado antes nem depois do Natal.</p>
              ) : (
                <label>
                  Seu nome
                  <input name="sender_name" maxLength={60} required placeholder="Como você gostaria de ser lembrado?" />
                </label>
              )}
              <fieldset className="color-picker">
                <legend>Escolha a cor da sua cartinha</legend>
                <div className="color-options">
                  {colors.map((color, index) => (
                    <label className="color-option" key={color.id} title={color.name}>
                      <input type="radio" name="color" value={color.id} defaultChecked={index === 0} />
                      <span style={{ '--letter-color': color.hex } as CSSVariables} />
                      <i>{color.name}</i>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label>
                Sua mensagem
                <textarea name="message" maxLength={1200} minLength={1} required rows={5} placeholder="Deixe aqui um desejo, uma lembrança ou um carinho…" />
                <small>Até 1.200 caracteres</small>
              </label>
              <button className="primary-cta form-submit" type="submit" disabled={sending}>
                {sending ? 'Pendurando sua cartinha…' : 'Pendurar minha cartinha'} <span aria-hidden="true">♥</span>
              </button>
            </form>
          </section>
        </div>
      )}

      {activeLetter && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setActiveLetter(null)
        }}>
          <section className="dialog-card opened-letter" role="dialog" aria-modal="true" aria-labelledby="opened-letter-title">
            <button className="dialog-close" onClick={() => setActiveLetter(null)} aria-label="Fechar">×</button>
            <span className="opened-seal" aria-hidden="true">♥</span>
            <p className="eyebrow">UMA PALAVRA QUE FLORESCEU</p>
            <h2 id="opened-letter-title">Com carinho, de {activeLetter.sender_name}</h2>
            <p className="letter-message">{activeLetter.message}</p>
            <p className="letter-signoff">Feliz Natal <span>♥</span></p>
          </section>
        </div>
      )}

      {toast && <div className="toast-message" role="status">{toast}</div>}
    </main>
  )
}

function TreeScene({
  tree,
  onLetterClick,
  flight,
}: {
  tree: Tree | null
  onLetterClick: (letter: Letter) => void
  flight: Letter | null
}) {
  const hasUnlockedLetters = tree?.letters.some((letter) => !letter.is_locked) ?? false
  const flightStyle: CSSVariables | undefined = flight
    ? {
        '--letter-color': colors.find((item) => item.id === flight.color)?.hex ?? '#e65b61',
        '--letter-x': `${flight.position_x}%`,
        '--letter-y': `${flight.position_y}%`,
        '--letter-mid-x': `${(5 + flight.position_x) / 2}%`,
        '--letter-mid-y': `${Math.max(0, (100 + flight.position_y) / 2 - 10)}%`,
        '--jesus-target-left': `${10 + flight.position_x * 0.8 - 12.5}%`,
        '--jesus-target-top': `${8 + flight.position_y * 0.8 - 11.75}%`,
        '--jesus-mid-left': `${(10 + flight.position_x * 0.8 - 12.5) / 2}%`,
        '--jesus-mid-top': `${(76 + 8 + flight.position_y * 0.8 - 11.75) / 2 - 8}%`,
      }
    : undefined

  return (
    <div className={`tree-scene ${hasUnlockedLetters ? 'is-unlocked' : ''} ${flight ? 'is-delivering' : ''}`}>
      <div className="scene-glow" aria-hidden="true" />
      <svg className="tree-illustration" viewBox="0 0 640 720" role="img" aria-label="Árvore de Natal iluminada">
        <defs>
          <linearGradient id="foliage" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#285e4d" />
            <stop offset="0.5" stopColor="#174638" />
            <stop offset="1" stopColor="#0d312b" />
          </linearGradient>
          <linearGradient id="trunk" x1="0" x2="1">
            <stop stopColor="#603e31" />
            <stop offset="0.5" stopColor="#9b6946" />
            <stop offset="1" stopColor="#57372e" />
          </linearGradient>
          <radialGradient id="star-glow">
            <stop stopColor="#ffedb4" stopOpacity=".85" />
            <stop offset="1" stopColor="#ffda79" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="320" cy="652" rx="208" ry="25" fill="#d5b987" opacity=".14" />
        <ellipse cx="320" cy="664" rx="250" ry="19" fill="#d5b987" opacity=".08" />
        <path d="M296 511h49v134h-49z" fill="url(#trunk)" />
        <path d="M306 533h8v85h-8zm24-10h7v104h-7z" fill="#d1a16e" opacity=".2" />
        <path d="M320 58 208 225h67L162 368h99L126 506h388L379 368h99L365 225h67z" fill="url(#foliage)" stroke="#6b9a75" strokeOpacity=".38" strokeWidth="3" />
        <path d="M208 225c61 45 163 45 224 0M162 368c87 60 229 60 316 0M126 506c108 65 280 65 388 0" fill="none" stroke="#83a77b" strokeOpacity=".38" strokeWidth="4" />
        <path d="M208 225h67M162 368h99M126 506h133" stroke="#c6a46a" strokeOpacity=".28" strokeWidth="4" />
        <circle cx="320" cy="52" r="72" fill="url(#star-glow)" />
        <path d="m320 18 10 24 26 2-20 16 7 25-23-14-23 14 7-25-20-16 26-2z" fill="#f3d48a" stroke="#fff1bc" strokeWidth="3" />
        <path d="M320 33v30m-15-15h30" stroke="#fff5cf" strokeWidth="2" opacity=".8" />
        <g className="tree-lights">
          <circle cx="320" cy="137" r="5" /><circle cx="288" cy="177" r="4" /><circle cx="350" cy="185" r="5" />
          <circle cx="247" cy="255" r="5" /><circle cx="302" cy="279" r="4" /><circle cx="367" cy="260" r="5" />
          <circle cx="206" cy="345" r="5" /><circle cx="269" cy="340" r="4" /><circle cx="341" cy="356" r="5" /><circle cx="424" cy="341" r="4" />
          <circle cx="171" cy="454" r="5" /><circle cx="242" cy="424" r="4" /><circle cx="316" cy="458" r="5" /><circle cx="388" cy="427" r="4" /><circle cx="468" cy="461" r="5" />
        </g>
        <g className="ornaments">
          <circle cx="320" cy="112" r="8" /><circle cx="263" cy="203" r="9" /><circle cx="377" cy="219" r="8" />
          <circle cx="220" cy="301" r="9" /><circle cx="320" cy="317" r="10" /><circle cx="420" cy="294" r="9" />
          <circle cx="177" cy="402" r="10" /><circle cx="271" cy="388" r="8" /><circle cx="370" cy="402" r="9" /><circle cx="461" cy="395" r="8" />
          <circle cx="218" cy="483" r="8" /><circle cx="322" cy="493" r="9" /><circle cx="420" cy="479" r="8" />
        </g>
        <g className="presents">
          <rect x="176" y="602" width="70" height="46" rx="5" fill="#9a4e47" />
          <path d="M207 602v46m-31-30h70" stroke="#e9c88b" strokeWidth="7" />
          <path d="M205 601c-22-15-15-28 1-19 8 4 9 12 9 19m2 0c22-15 15-28-1-19-8 4-9 12-9 19" fill="none" stroke="#e9c88b" strokeWidth="5" />
          <rect x="398" y="590" width="75" height="58" rx="5" fill="#315c50" />
          <path d="M432 590v58m-34-36h75" stroke="#d4aa69" strokeWidth="7" />
          <rect x="333" y="616" width="52" height="33" rx="4" fill="#bd8352" />
          <path d="M358 616v33m-25-20h52" stroke="#f0d7a4" strokeWidth="5" />
          <rect x="111" y="618" width="55" height="36" rx="4" fill="#a96e46" />
          <path d="M138 618v36m-27-22h55" stroke="#e9c88b" strokeWidth="5" />
          <rect x="481" y="619" width="49" height="35" rx="4" fill="#546b87" />
          <path d="M505 619v35m-24-21h49" stroke="#d8c38d" strokeWidth="5" />
        </g>
        <g className="ground-sparkles" fill="#e7d19a">
          <circle cx="87" cy="662" r="2" /><circle cx="553" cy="659" r="2" />
          <path d="m177 666 3 6 6 1-6 2-3 6-2-6-6-2 6-1z" />
          <path d="m462 664 2 5 5 1-5 2-2 5-2-5-5-2 5-1z" />
        </g>
      </svg>
      <div className="tree-topline" aria-hidden="true">✦ <span>✧</span> ✦</div>
      <div className="letter-layer">
        {tree?.letters.map((letter) => {
          const color = colors.find((item) => item.id === letter.color)?.hex ?? '#e65b61'
          return (
            <button
              key={letter.id}
              className={`hanging-letter ${letter.is_locked ? 'is-locked' : 'is-open'} ${flight?.id === letter.id ? 'is-arriving' : ''}`}
              style={{
                '--letter-color': color,
                '--letter-x': `${letter.position_x}%`,
                '--letter-y': `${letter.position_y}%`,
              } as CSSVariables}
              onClick={() => onLetterClick(letter)}
              aria-label={letter.is_locked
                ? letter.sender_name
                  ? `Cartinha de ${letter.sender_name}, fechada até o Natal`
                  : 'Cartinha fechada até o Natal'
                : `Cartinha de ${letter.sender_name}`}
              title={letter.is_locked
                ? letter.sender_name
                  ? `De ${letter.sender_name} · mensagem guardada até o Natal`
                  : 'Mensagem guardada até o Natal'
                : `Cartinha de ${letter.sender_name}`}
            >
              <span className="letter-string" />
              <span className="letter-envelope"><i>{letter.is_locked ? '✦' : '♥'}</i></span>
            </button>
          )
        })}
        {flight && (
          <span
            className="flying-letter"
            style={flightStyle}
            aria-hidden="true"
          >
            <i>♥</i>
          </span>
        )}
      </div>
      <div className="jesus-gif-slot" style={flightStyle} aria-hidden="true">
        <img src="/assets/jesusinho.gif" alt="" onError={(event) => { event.currentTarget.hidden = true }} />
      </div>
      <div className="scene-halo" aria-hidden="true" />
    </div>
  )
}

function Countdown({ target }: { target: string }) {
  const [remaining, setRemaining] = useState(() => Math.max(0, new Date(target).getTime() - Date.now()))

  useEffect(() => {
    const update = () => setRemaining(Math.max(0, new Date(target).getTime() - Date.now()))
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [target])

  const seconds = Math.floor(remaining / 1000)
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60

  return (
    <div className="countdown-wrap" aria-label="Contagem regressiva para a abertura das cartas">
      <p>AS PALAVRAS FLORESCEM EM</p>
      <div className="countdown">
        <span><b>{String(days).padStart(2, '0')}</b><i>dias</i></span>
        <b className="count-separator">:</b>
        <span><b>{String(hours).padStart(2, '0')}</b><i>horas</i></span>
        <b className="count-separator">:</b>
        <span><b>{String(minutes).padStart(2, '0')}</b><i>min</i></span>
        <b className="count-separator">:</b>
        <span><b>{String(remainder).padStart(2, '0')}</b><i>seg</i></span>
      </div>
      <small>25 de dezembro · 00:00 · horário de Brasília</small>
    </div>
  )
}

export default App
