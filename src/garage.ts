import { miniature, colorFor } from './livery.ts'
import { homeCard, inviteCard, invitePath, showCard } from './cards.ts'
import { capture } from './analytics.ts'
import { MAX_PLAYERS, type Seat } from './contact.ts'
import type { Status } from './race.ts'
import './garage.css'

const key = (id: string) => 'gp.seat.' + id
const closeButton = `<button type="button" class="pit-x" data-pit="exit" aria-label="Leave"><svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><path d="m5 5 10 10M5 15 15 5"/></svg></button>`
export const pitButton = (name: string, text: string, secondary = false) =>
  `<button type="button" class="pit-action${secondary ? ' light' : ''}" data-pit="${name}">${text}</button>`
export const driverBadge = (seat: number, me: number) =>
  `<span class="pit-driver">${miniature(seat)}<strong>${colorFor(seat)}</strong>${seat === me ? '<span>(you)</span>' : ''}</span>`

// Native top layer keeps the modal above WebGL, traps focus, and leaves
// the underlying form intact while the game and calendar load.
export class Garage {
  el = document.createElement('dialog')
  name?: string
  id?: string
  ticket?: string
  seat: Seat = 0
  url = ''
  trigger: HTMLElement | null
  title = 'Demo track'
  action: (id: string) => void = () => {}
  cleanup = () => {}
  exit: (back?: boolean) => void
  private copied = 0
  private started = false
  private phase = ''
  private lobbyMask = ''
  constructor(
    name: string | undefined,
    id: string | undefined,
    close: () => void,
    join: (panel: Garage) => void,
  ) {
    this.name = name
    this.id = id
    if (id) showCard(inviteCard)
    this.trigger = document.querySelector(id ? '#user' : name ? '#solo button' : '[data-do="example"]')
    if (id) {
      try {
        this.ticket = sessionStorage.getItem(key(id)) ?? undefined
      } catch {}
    } else history.pushState({ privateRace: true }, '', location.href)
    const el = this.el
    el.className = 'gp-room'
    el.setAttribute('aria-labelledby', 'pit-title')
    document.body.append(el)
    this.exit = (back = false) => {
      if (!el.isConnected) return
      clearTimeout(this.copied)
      if (this.id)
        try {
          sessionStorage.removeItem(key(this.id))
        } catch {}
      el.close()
      el.remove()
      this.cleanup()
      if (!back)
        history.replaceState(null, '', '/' + (location.search === '?night=1' ? location.search : ''))
      showCard(homeCard)
      close()
      if (this.trigger?.isConnected) this.trigger.focus({ preventScroll: true })
      else document.querySelector<HTMLInputElement>('#user')?.focus({ preventScroll: true })
    }
    el.oncancel = (e) => {
      e.preventDefault()
      this.cancel()
    }
    el.onkeydown = (e) => {
      if (
        e.key === 'Escape' ||
        (this.phase === 'menu' && e.code === 'KeyP' && !e.metaKey && !e.altKey && !e.ctrlKey)
      ) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) this.cancel()
        return
      }
      if (e.key !== 'Tab') return
      const items = [...el.querySelectorAll<HTMLElement>('button:enabled,input')].filter(
        (i) => i.getClientRects().length,
      )
      if (!items.length) return
      if (
        e.shiftKey &&
        (document.activeElement === items[0] || document.activeElement?.id === 'pit-title')
      ) {
        e.preventDefault()
        items.at(-1)!.focus()
      } else if (!e.shiftKey && document.activeElement === items.at(-1)) {
        e.preventDefault()
        items[0].focus()
      }
    }
    const start = () => {
      if (this.started) return
      this.started = true
      this.busy(
        this.ticket
          ? 'Reconnecting…'
          : id
            ? 'Joining race…'
            : name
              ? 'Loading your track…'
              : 'Creating room…',
      )
      join(this)
    }
    el.onclick = (e) => {
      e.stopPropagation()
      const target = (e.target as Element).closest<HTMLElement>('[data-pit]')
      const a = target?.dataset.pit
      if (a === 'exit') this.exit()
      else if (a === 'join') start()
      else if (a === 'copy') void this.copy()
      else if (a) this.action(a)
    }
    if (id && !/^[a-zA-Z0-9_-]{32}$/.test(id))
      this.error(
        'Invite unavailable',
        'Check that you have the entire link, or ask your friend for a new one.',
      )
    else if (id && !this.ticket) {
      capture('multiplayer_invite_opened', { race_mode: 'multiplayer', player_role: 'guest' })
      this.open(
        'join',
        `<div class="pit-welcome">${miniature('two')}<h2 id="pit-title">Join the race</h2><p>Up to ${MAX_PLAYERS} drivers share the track.</p></div>${pitButton('join', 'Join race')}`,
        'join',
      )
    } else start()
  }
  private cancel() {
    if (this.phase === 'menu') this.action('resume')
    else this.exit()
  }
  get active() {
    return this.el.isConnected
  }
  open(phase: string, body: string, focus = 'title', closable = true) {
    if (!this.active) return
    const el = this.el
    this.phase = phase
    if (phase !== 'lobby') this.lobbyMask = ''
    el.dataset.page = phase
    el.innerHTML = (closable ? closeButton : '') + body
    // A held Enter from Join must never activate Leave. The title gives
    // screen readers the new state without focusing the close button.
    const target = focus === 'title' ? el.querySelector<HTMLElement>('#pit-title') : this.button(focus)
    if (target) {
      if (focus === 'title') target.tabIndex = -1
      target.autofocus = true
    }
    if (!el.open) el.showModal()
    target?.focus({ preventScroll: true })
  }
  hide() {
    this.phase = ''
    this.lobbyMask = ''
    this.el.close()
    this.el.replaceChildren()
  }
  button(name: string) {
    return this.el.querySelector<HTMLButtonElement>('[data-pit="' + name + '"]')
  }
  busy(text: string) {
    this.open(
      'busy',
      `<h2 id="pit-title">${this.id ? 'Private race' : 'Online lobby'}</h2><p role="status" class="pit-loading"></p>`,
    )
    this.note(text)
  }
  note(text: string) {
    const item = this.el.querySelector('[role=status]')
    if (item && item.textContent !== text) item.textContent = text
  }
  error(title: string, text: string) {
    this.open(
      'error',
      `<h2 id="pit-title"></h2><p role="alert"></p>${pitButton('exit', 'Back to home')}`,
      'exit',
      false,
    )
    this.el.querySelector('h2')!.textContent = title
    this.el.querySelector('p')!.textContent = text
  }
  assigned(id: string, ticket: string, seat: Seat, track: string) {
    this.id = id
    this.ticket = ticket
    this.seat = seat
    this.title = track
    this.url =
      location.origin + invitePath + (location.search === '?night=1' ? location.search : '') + '#race=' + id
    try {
      sessionStorage.setItem(key(id), ticket)
    } catch {}
    if (location.href !== this.url) history.replaceState({ privateRace: true }, '', this.url)
    showCard(inviteCard)
  }
  lobby(state: Status) {
    const host = this.seat === 0
    const max = state.maxPlayers ?? MAX_PLAYERS
    const occupied: number[] = []
    for (let i = 0; i < max; i++) {
      if (state.active?.[i] || state.connected[i] || i === 0 || i === this.seat) occupied.push(i)
    }
    if (occupied.length < 2) {
      const next = occupied.includes(1) ? 0 : 1
      occupied.push(next)
      occupied.sort((a, b) => a - b)
    }
    const mask = occupied.join(',')
    if (this.phase !== 'lobby') {
      this.open(
        'lobby',
        `<button type="button" class="pit-audio" data-pit="audio" aria-label="Sound"></button>
        <div class="pit-heading"><h2 id="pit-title">${host ? 'Invite friends' : 'You’re in'}</h2><p class="pit-name"></p></div>
      ${host ? `<div class="pit-link"><input aria-label="Invite link" readonly spellcheck="false" inputmode="none">${pitButton('copy', 'Copy link')}</div>` : ''}
      <div class="pit-drivers" aria-live="polite"></div>
      <p role="status"></p>
      ${host ? pitButton('ready', 'Start race') : ''}`,
        host ? 'copy' : 'title',
      )
      this.el.querySelector('.pit-name')!.textContent = this.title
      const link = this.el.querySelector('input')
      if (link) {
        link.value = this.url
        link.onfocus = link.onclick = () => link.select()
      }
      this.lobbyMask = ''
    }
    const list = this.el.querySelector('.pit-drivers')!
    if (this.lobbyMask !== mask) {
      this.lobbyMask = mask
      list.innerHTML = occupied
        .map(
          (s) => `<div data-seat="${s}">${driverBadge(s, this.seat)}<span class="pit-state"></span></div>`,
        )
        .join('')
    }
    const connectedSeats = occupied.filter((i) => state.connected[i])
    const activeOccupied = occupied.filter((i) => state.active?.[i] || state.connected[i])
    const enough = connectedSeats.length >= 2 && activeOccupied.every((i) => state.connected[i])
    const allPrepared = activeOccupied.every((i) => state.prepared[i])
    const guestsReady = activeOccupied.filter((i) => i > 0).every((i) => state.ready[i])
    list.querySelectorAll<HTMLElement>('[data-seat]').forEach((row) => {
      const i = Number(row.dataset.seat)
      const el = row.querySelector<HTMLElement>('.pit-state')!
      const text = !state.connected[i]
        ? 'Waiting'
        : state.ready[i] || (state.prepared[i] && i === 0)
          ? 'Ready'
          : 'Loading…'
      if (text !== el.textContent) el.textContent = text
      el.classList.toggle('online', !!state.connected[i])
    })
    const start = this.button('ready')
    if (start) {
      start.hidden = !enough
      start.disabled = !allPrepared || !guestsReady || state.ready[0]
      start.textContent =
        connectedSeats.length > 2 ? `Start race (${connectedSeats.length} drivers)` : 'Start race'
    }
    this.note(
      state.r > 0 && enough && (!allPrepared || !guestsReady)
        ? 'Start paused. Waiting for all drivers…'
        : !enough
          ? host
            ? `Share the link to invite up to ${max - 1} friends (${connectedSeats.length}/${max}).`
            : !state.connected[0]
              ? 'Waiting for the host to reconnect…'
              : `Waiting for drivers (${connectedSeats.length}/${max})…`
          : !allPrepared
            ? 'Preparing cars…'
            : host
              ? guestsReady
                ? state.r > 0
                  ? 'All drivers are back. Start when ready.'
                  : connectedSeats.length < max
                    ? `${connectedSeats.length}/${max} drivers ready. Start now or invite more.`
                    : `All ${max} drivers ready.`
                : 'Waiting for drivers to finish loading…'
              : `Waiting for the host to start (${connectedSeats.length}/${max})…`,
    )
  }
  private manual() {
    const field = this.el.querySelector('input')
    field?.focus()
    field?.select()
    this.note('Link selected. Copy it from the field above.')
  }
  private async copy() {
    const button = this.button('copy')!
    try {
      await navigator.clipboard.writeText(this.url)
      capture('multiplayer_invite_copied', { race_mode: 'multiplayer', player_role: 'host' })
      button.textContent = 'Copied'
      clearTimeout(this.copied)
      this.copied = window.setTimeout(() => (button.textContent = 'Copy link'), 1900)
    } catch {
      this.manual()
    }
  }
}
