import { navigation, mountNavigation } from './navigation.ts'
import { handleOK } from './calendar.ts'
import { userName } from './conditions.ts'
import { gameLogo } from './identity.ts'

// Pre-rendered clips keep the landing page independent of WebGL.
function preview(mode: string, title: string, subtitle: string) {
  return `<label class="preview ${mode}">
 <input type="radio" name="opponents" value="${mode}" ${mode === 'grid' ? 'checked' : ''}>
 <video muted loop playsinline aria-hidden="true" poster="/${mode}.jpg" preload="none"><source src="/${mode}.mp4" type="video/mp4"></video>
 <i aria-hidden="true"></i>
 <svg aria-hidden="true" viewBox="0 0 200 200" class="spray" fill="currentColor">
   <path d="M0 5L91 0 25 8 38 10 6 16 1 56 0 49ZM200 130L190 167 177 156 169 186 154 176 136 197 82 200 141 192 154 168 166 179 174 147 187 159Z"/>
   <path d="M0 123L49 107 15 122 32 119 0 139ZM200 168L181 189 198 182 173 200H200Z"/>
   <circle cx="160" cy="159" r="2"/><circle cx="156" cy="153" r="1"/><circle cx="181" cy="137" r="2.5"/><circle cx="188" cy="142" r="1"/>
 </svg><strong>${title}</strong><small>${subtitle}</small>
 </label>`
}
function homePage() {
  return `<div class="page home">
    <div class="attract" aria-hidden="true"><video muted loop playsinline poster="/drift.jpg" preload="none" src="/drift.mp4"></video></div>
    <div class="start">
      ${gameLogo}
      <h1>Your commits build the track.</h1>
      <div class="opponents" role="radiogroup" aria-label="Race mode">
        ${preview('solo', 'Solo', 'Time trial')}
        ${preview('grid', 'Street race', '7 AI rivals')}
        ${preview('online', 'Online', 'Up to 5 players')}
      </div>
      <form id="solo" novalidate>
        <label for="user"><span aria-hidden="true">@</span>
          <input id="user" name="user" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="2048" enterkeyhint="go" required placeholder="GitHub username" aria-label="GitHub username" aria-describedby="lookup-note">
        </label>
        <button type="submit">
          <span>Race</span>
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="M3 10h14m-5-5 5 5-5 5" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </form>
      <div class="below">
        <p id="lookup-note" role="status"></p>
        <button type="button" data-do="example">Race demo track</button>
        <span class="pending" role="status"></span>
      </div>
    </div>
    <footer class="byline">
      <a href="https://shipar.vercel.app/" target="_blank" rel="noopener noreferrer">Redesigned &amp; rebuilt by <b>TheShipar</b></a>
      <a href="https://x.com/handotdev" target="_blank" rel="noopener noreferrer">Original game by <b>handotdev</b></a>
    </footer>
    ${navigation(
      `        <button type="button" data-do="cup">Race a friend</button>
        <button type="button" data-do="guide">How to drive</button>
        <button type="button" data-do="options">Settings</button>
`,
    )}
  </div>`
}

type Run = (command: string, current: () => boolean, name?: string) => Promise<void>

export function mountCover(container: HTMLElement, run: Run, prepare: () => void) {
  container.innerHTML = homePage()
  const root = container.firstElementChild as HTMLElement
  const input = root.querySelector<HTMLInputElement>('#user')!
  const form = root.querySelector<HTMLFormElement>('#solo')!
  const submit = form.querySelector('button')!
  const note = root.querySelector<HTMLElement>('#lookup-note')!
  const status = root.querySelector<HTMLElement>('.pending')!
  const demo = root.querySelector<HTMLButtonElement>('[data-do=example]')!
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  if (!motion.matches)
    root.querySelectorAll('video').forEach((video) => {
      video.muted = true
      void video.play().catch(() => {}) // Posters remain visible if autoplay is restricted.
    })
  const scene = root.querySelector<HTMLElement>('.attract')!
  root.onpointermove = (e) => {
    if (e.pointerType !== 'mouse' || motion.matches) return
    scene.style.setProperty('--pan', (0.5 - e.clientX / innerWidth) * 4 + '%')
    scene.style.setProperty('--tilt', (0.5 - e.clientY / innerHeight) * 3 + '%')
  }
  root.onpointerleave = () => {
    scene.style.removeProperty('--pan')
    scene.style.removeProperty('--tilt')
  }
  const spray = new Audio('/tag.wav')
  spray.volume = 0.34
  let lastTag = -Infinity
  function tag() {
    if (performance.now() - lastTag < 160) return
    try {
      if (localStorage.getItem('gp.sound') === '0') return
    } catch {
      return
    }
    lastTag = performance.now()
    spray.currentTime = 0
    void spray.play().catch(() => {})
  }
  root.querySelectorAll<HTMLElement>('.preview').forEach((card) => {
    card.onpointerenter = (e) => {
      if (e.pointerType === 'mouse') tag()
    }

    card.addEventListener('focusin', () => {
      if (card.matches(':has(:focus-visible)')) tag()
    })
    card.onpointerdown = (e) => {
      if (e.pointerType !== 'mouse' || (spray.paused && !spray.currentTime)) tag()
    }
  })
  let request = 0
  function reset() {
    request++
    for (const button of [submit, demo]) {
      button.removeAttribute('aria-busy')
      button.disabled = false
    }
    input.removeAttribute('aria-invalid')
    note.textContent = ''
    status.textContent = ''
  }
  mountNavigation(root, () => {
    reset()
    prepare()
  })
  async function activate(button: HTMLButtonElement) {
    if (button.disabled) return
    reset()
    const ticket = request
    const current = () => root.isConnected && ticket === request
    const personal = button === submit
    const name = personal ? userName(input.value) : undefined
    if (personal && !handleOK(name)) {
      input.setAttribute('aria-invalid', 'true')
      note.textContent = name ? 'Check the GitHub username and try again.' : 'Enter a GitHub username.'
      input.focus()
      return
    }
    if (personal || button === demo) {
      status.textContent = personal ? 'Loading your track…' : 'Loading demo…'
      button.setAttribute('aria-busy', 'true')
      button.disabled = true
      input.blur()
    }
    try {
      const online = root.querySelector<HTMLInputElement>('.online input')!.checked
      await run(
        online && (personal || button === demo) ? 'friend' : (button.dataset.do ?? 'profile'),
        current,
        name,
      )
    } catch (e) {
      if (!current()) return
      note.textContent = e instanceof Error ? e.message : 'Could not load the game. Try again.'
      if (personal) input.setAttribute('aria-invalid', 'true')
    } finally {
      if (current()) {
        status.textContent = ''
        button.removeAttribute('aria-busy')
        button.disabled = false
      }
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    e.stopPropagation()
    void activate(submit)
  }
  root.onclick = (e) => {
    e.stopPropagation()
    const button = (e.target as Element).closest<HTMLButtonElement>('button')
    if (button?.dataset.do) void activate(button)
  }
  root.querySelectorAll<HTMLInputElement>('[name=opponents]').forEach((option) => {
    option.onchange = () => {
      reset()
      const live = option.value === 'online'
      submit.querySelector('span')!.textContent = live ? 'Host' : 'Race'
      demo.textContent = live ? 'Host two demo tracks' : 'Race demo track'
    }
  })
  input.oninput = reset
  input.onfocus = prepare
  demo.onpointerenter = prepare
}
