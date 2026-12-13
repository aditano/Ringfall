/**
 * Halo: Combat Evolved–inspired title screen.
 * Typographic list chrome over a live 3D ringworld backdrop — no glass cards.
 */

import type { GameSettings, UserSettings } from '../settings/GameSettings'
import { prefersTouchInput } from './TouchControls'
import { SettingsPanel } from './SettingsPanel'

export type MenuUiSound = 'move' | 'select' | 'back'

export interface MainMenuOptions {
  parent?: HTMLElement
  title?: string
  subtitle?: string
  onPlay?: () => void
  onSettingsApply?: (settings: UserSettings) => void
  onUiSound?: (kind: MenuUiSound) => void
  requestPointerLockTarget?: HTMLElement | null
  settings?: GameSettings
}

const STYLE_ID = 'ringfall-menu-styles'
const FONT_ID = 'ringfall-menu-fonts'

type MenuAction = 'campaign' | 'settings'

const MENU_CSS = `
.rf-menu {
  --m-steel: #9ec8e8;
  --m-steel-dim: rgba(120, 170, 210, 0.48);
  --m-select: #f0f8ff;
  --m-accent: #7ec8ff;
  --m-line: rgba(126, 200, 255, 0.22);
  position: absolute;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: stretch;
  justify-content: flex-start;
  font-family: "Chakra Petch", "Rajdhani", system-ui, sans-serif;
  color: var(--m-steel);
  overflow: hidden;
  opacity: 1;
  transition: opacity 0.7s ease, visibility 0.7s;
  visibility: visible;
}
.rf-menu.rf-hidden {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
}
.rf-menu-bg {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(90deg, rgba(1, 2, 8, 0.72) 0%, rgba(1, 2, 8, 0.38) 28%, rgba(1, 2, 8, 0.08) 52%, transparent 70%),
    linear-gradient(180deg, rgba(1, 2, 8, 0.28) 0%, transparent 30%, transparent 72%, rgba(1, 2, 8, 0.4) 100%);
  pointer-events: none;
}
.rf-menu-chrome {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  justify-content: center;
  margin-left: clamp(1.5rem, 7vw, 5.5rem);
  padding: 2rem 0 2.25rem;
  max-width: min(28rem, 86vw);
  animation: rf-ce-in 0.95s ease both;
}
.rf-menu-brand {
  margin: 0 0 1.75rem;
  padding-bottom: 1.15rem;
  border-bottom: 1px solid var(--m-line);
}
.rf-menu-eyebrow {
  font-family: "Chakra Petch", sans-serif;
  font-weight: 500;
  letter-spacing: 0.38em;
  font-size: 0.68rem;
  color: var(--m-accent);
  margin: 0 0 0.55rem;
  text-transform: uppercase;
}
.rf-menu-title {
  font-family: "Orbitron", "Chakra Petch", sans-serif;
  font-weight: 700;
  font-size: clamp(3.1rem, 9vw, 5.4rem);
  letter-spacing: 0.12em;
  line-height: 0.92;
  margin: 0;
  color: #f4f7fa;
  text-shadow:
    0 0 28px rgba(126, 200, 255, 0.35),
    0 2px 0 rgba(0, 0, 0, 0.55),
    0 12px 40px rgba(0, 0, 0, 0.55);
  background: linear-gradient(180deg, #ffffff 0%, #c8e4f8 45%, #6a9cc8 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 2px 1px rgba(0, 0, 0, 0.65));
}
.rf-menu-sub {
  margin: 0.85rem 0 0;
  max-width: 22rem;
  font-size: 0.95rem;
  font-weight: 400;
  letter-spacing: 0.04em;
  line-height: 1.45;
  color: rgba(190, 206, 220, 0.72);
}
.rf-menu-status {
  margin: 0 0 0.85rem;
  font-family: "Chakra Petch", sans-serif;
  font-size: 0.72rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--m-accent);
}
.rf-menu-status[hidden] { display: none; }
.rf-menu-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.rf-menu-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.65rem;
  margin: 0;
  padding: 0.55rem 0.35rem 0.55rem 0;
  border: 0;
  background: transparent;
  color: var(--m-steel-dim);
  font-family: "Chakra Petch", sans-serif;
  font-weight: 600;
  font-size: clamp(1.05rem, 2.4vw, 1.28rem);
  letter-spacing: 0.28em;
  text-transform: uppercase;
  text-align: left;
  cursor: pointer;
  pointer-events: auto;
  transition: color 0.12s ease, transform 0.12s ease, text-shadow 0.12s ease;
}
.rf-menu-item::before {
  content: "";
  display: inline-block;
  width: 0.55rem;
  height: 0.55rem;
  flex-shrink: 0;
  clip-path: polygon(0 0, 100% 50%, 0 100%);
  background: transparent;
  transition: background 0.12s ease, transform 0.12s ease;
}
.rf-menu-item:hover:not(:disabled),
.rf-menu-item:focus-visible {
  outline: none;
  color: rgba(230, 238, 246, 0.92);
}
.rf-menu-item.rf-selected {
  color: var(--m-select);
  text-shadow: 0 0 22px rgba(126, 200, 255, 0.55), 0 0 6px rgba(255, 255, 255, 0.35);
  transform: translateX(2px);
}
.rf-menu-item.rf-selected::before {
  background: var(--m-accent);
  transform: scale(1.05);
  box-shadow: 0 0 10px rgba(212, 181, 106, 0.45);
}
.rf-menu-item:disabled {
  cursor: progress;
  opacity: 0.45;
}
.rf-menu-item:disabled.rf-selected {
  opacity: 0.7;
}
.rf-menu-footer {
  margin-top: 1.75rem;
  padding-top: 1rem;
  border-top: 1px solid var(--m-line);
}
.rf-menu-hint {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.5rem;
  margin: 0;
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  color: rgba(160, 178, 196, 0.55);
}
.rf-key {
  display: inline-block;
  padding: 0.05rem 0.32rem;
  border: 1px solid rgba(180, 200, 220, 0.28);
  border-bottom-width: 2px;
  background: rgba(6, 10, 16, 0.55);
  color: rgba(220, 230, 240, 0.85);
  font-family: "Chakra Petch", sans-serif;
  font-size: 0.62rem;
  letter-spacing: 0.1em;
}
.rf-menu-credits {
  margin: 0.75rem 0 0;
  font-size: 0.68rem;
  letter-spacing: 0.04em;
  color: rgba(150, 168, 184, 0.45);
}
.rf-menu-credits a {
  color: rgba(190, 206, 220, 0.7);
  text-decoration: none;
}
.rf-menu-credits a:hover { text-decoration: underline; color: var(--m-steel); }
.rf-menu.rf-settings-open .rf-menu-chrome {
  visibility: hidden;
  pointer-events: none;
}
@keyframes rf-ce-in {
  from { opacity: 0; transform: translateX(-12px); }
  to { opacity: 1; transform: translateX(0); }
}
@media (max-width: 700px) {
  .rf-menu { align-items: flex-end; }
  .rf-menu-bg {
    background:
      linear-gradient(180deg, rgba(2, 4, 10, 0.15) 0%, rgba(2, 4, 10, 0.55) 42%, rgba(2, 4, 10, 0.92) 100%);
  }
  .rf-menu-chrome {
    margin: 0;
    padding: 1.15rem 1.1rem calc(1.35rem + env(safe-area-inset-bottom));
    max-width: none;
    width: 100%;
    justify-content: flex-end;
    background: linear-gradient(180deg, transparent, rgba(2, 4, 10, 0.55) 18%);
  }
  .rf-menu-brand {
    margin-bottom: 1.1rem;
    padding-bottom: 0.85rem;
  }
  .rf-menu-title { font-size: 2.6rem; letter-spacing: 0.1em; }
  .rf-menu-item { letter-spacing: 0.22em; font-size: 1.05rem; }
}
`

function ensureFonts(): void {
  if (document.getElementById(FONT_ID)) return
  const link = document.createElement('link')
  link.id = FONT_ID
  link.rel = 'stylesheet'
  link.href =
    'https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@400;500;600;700&family=Orbitron:wght@500;600;700&display=swap'
  document.head.appendChild(link)
}

function ensureStyles(): void {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null
  if (!style) {
    style = document.createElement('style')
    style.id = STYLE_ID
    document.head.appendChild(style)
  }
  style.textContent = MENU_CSS
}

export class MainMenu {
  readonly root: HTMLElement
  private readonly settingsPanel: SettingsPanel | null
  private readonly playBtn: HTMLButtonElement
  private readonly settingsBtn: HTMLButtonElement
  private readonly items: HTMLButtonElement[]
  private onPlay: (() => void) | null
  private onSettingsApply: ((s: UserSettings) => void) | null
  private onUiSound: ((kind: MenuUiSound) => void) | null
  private pointerLockTarget: HTMLElement | null
  private dismissed = false
  private selectedIndex = 0
  private readonly onKeyDown: (e: KeyboardEvent) => void

  constructor(opts: MainMenuOptions = {}) {
    ensureFonts()
    ensureStyles()

    const title = opts.title ?? 'RINGFALL'
    const subtitle = opts.subtitle ?? 'Infinite Protocols'
    this.onPlay = opts.onPlay ?? null
    this.onSettingsApply = opts.onSettingsApply ?? null
    this.onUiSound = opts.onUiSound ?? null
    this.pointerLockTarget = opts.requestPointerLockTarget ?? document.body

    const parent = opts.parent ?? document.body
    this.root = document.createElement('div')
    this.root.className = 'rf-menu'
    this.root.dataset.state = 'ready'
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.root.setAttribute('aria-labelledby', 'rf-menu-title')

    this.root.innerHTML = `
      <div class="rf-menu-bg"></div>
      <div class="rf-menu-chrome">
        <header class="rf-menu-brand">
          <div class="rf-menu-eyebrow">Combat Evolved inspired</div>
          <h1 id="rf-menu-title" class="rf-menu-title">${escapeHtml(title)}</h1>
          <p class="rf-menu-sub">${escapeHtml(subtitle)}</p>
        </header>
        <p class="rf-menu-status" hidden></p>
        <div class="rf-menu-list" role="menu" aria-label="Main menu">
          <button type="button" class="rf-menu-item rf-play rf-selected" role="menuitem" data-action="campaign">Campaign</button>
          <button type="button" class="rf-menu-item rf-settings-open" role="menuitem" data-action="settings">Settings</button>
        </div>
        <div class="rf-menu-footer">
          <p class="rf-menu-hint">${
            prefersTouchInput()
              ? '<span class="rf-key">Stick</span> move <span class="rf-key">Drag</span> look <span class="rf-key">Fire</span> <span class="rf-key">Use</span> <span class="rf-key">Frag</span>'
              : '<span class="rf-key">↑↓</span> select <span class="rf-key">Enter</span> confirm <span class="rf-key">WASD</span> move <span class="rf-key">Mouse</span> look'
          }</p>
          <p class="rf-menu-credits">Terrain, props, and sky from <a href="https://polyhaven.com" target="_blank" rel="noopener noreferrer">Poly Haven</a> · CC0</p>
        </div>
      </div>
    `

    parent.appendChild(this.root)
    this.playBtn = this.root.querySelector('.rf-play')!
    this.settingsBtn = this.root.querySelector('.rf-settings-open')!
    this.items = [this.playBtn, this.settingsBtn]

    for (const item of this.items) {
      item.addEventListener('mouseenter', () => {
        const action = item.dataset.action as MenuAction
        this.selectAction(action, true)
      })
      item.addEventListener('focus', () => {
        const action = item.dataset.action as MenuAction
        this.selectAction(action, true)
      })
      item.addEventListener('click', () => {
        const action = item.dataset.action as MenuAction
        this.activate(action)
      })
    }

    this.onKeyDown = (e: KeyboardEvent) => this.handleKey(e)
    window.addEventListener('keydown', this.onKeyDown)

    this.settingsPanel = opts.settings
      ? new SettingsPanel({
          parent: this.root,
          settings: opts.settings,
          onApply: (s) => this.onSettingsApply?.(s),
          onClose: () => {
            this.root.classList.remove('rf-settings-open')
            this.sound('back')
            this.items[this.selectedIndex]?.focus()
          },
          onUiSound: (kind) => this.onUiSound?.(kind),
        })
      : null

    this.syncSelection(false)
  }

  setCallbacks(opts: {
    onPlay?: () => void
    onSettingsApply?: (s: UserSettings) => void
    onUiSound?: (kind: MenuUiSound) => void
  }): void {
    if (opts.onPlay) this.onPlay = opts.onPlay
    if (opts.onSettingsApply) this.onSettingsApply = opts.onSettingsApply
    if (opts.onUiSound) this.onUiSound = opts.onUiSound
  }

  setPointerLockTarget(el: HTMLElement | null): void {
    this.pointerLockTarget = el
  }

  /** Disable Campaign while the CC0 library is still streaming in. */
  setBusy(message: string | null): void {
    const status = this.root.querySelector('.rf-menu-status') as HTMLElement | null
    if (message) {
      if (status) {
        status.hidden = false
        status.textContent = message
      }
      this.playBtn.disabled = true
      this.root.dataset.state = 'loading'
      if (this.selectedIndex === 0) this.selectAction('settings', false)
      return
    }
    if (status) {
      status.hidden = true
      status.textContent = ''
    }
    this.playBtn.disabled = false
    this.root.dataset.state = 'ready'
    // Return highlight to Campaign once the ring finishes loading
    this.selectAction('campaign', false)
  }

  show(): void {
    this.dismissed = false
    this.root.classList.remove('rf-hidden')
    this.syncSelection(false)
  }

  hide(): void {
    this.dismissed = true
    this.root.classList.add('rf-hidden')
    this.closeSettings()
  }

  get isVisible(): boolean {
    return !this.dismissed
  }

  openSettings(): void {
    this.root.classList.add('rf-settings-open')
    this.settingsPanel?.open()
  }

  closeSettings(): void {
    this.settingsPanel?.close()
    this.root.classList.remove('rf-settings-open')
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown)
    this.settingsPanel?.dispose()
    this.root.remove()
  }

  private handleKey(e: KeyboardEvent): void {
    if (this.dismissed || this.settingsPanel?.isOpen) return
    const key = e.key
    if (key === 'ArrowDown' || key === 's' || key === 'S') {
      e.preventDefault()
      this.moveSelection(1)
      return
    }
    if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      e.preventDefault()
      this.moveSelection(-1)
      return
    }
    if (key === 'Enter' || key === ' ') {
      e.preventDefault()
      const action = this.items[this.selectedIndex]?.dataset.action as MenuAction | undefined
      if (action) this.activate(action)
    }
  }

  private moveSelection(delta: number): void {
    const enabled = this.items
      .map((el, i) => ({ el, i }))
      .filter(({ el }) => !el.disabled)
    if (enabled.length === 0) return
    const pos = enabled.findIndex(({ i }) => i === this.selectedIndex)
    const next = enabled[(pos < 0 ? 0 : pos + delta + enabled.length) % enabled.length]!
    this.selectAction(next.el.dataset.action as MenuAction, true)
  }

  private selectAction(action: MenuAction, playSound: boolean): void {
    const index = this.items.findIndex((el) => el.dataset.action === action)
    if (index < 0) return
    const item = this.items[index]!
    if (item.disabled) return
    if (index === this.selectedIndex) {
      this.syncSelection(false)
      return
    }
    this.selectedIndex = index
    this.syncSelection(playSound)
  }

  private syncSelection(playSound: boolean): void {
    this.items.forEach((el, i) => {
      el.classList.toggle('rf-selected', i === this.selectedIndex)
      el.setAttribute('aria-current', i === this.selectedIndex ? 'true' : 'false')
    })
    if (playSound) this.sound('move')
  }

  private activate(action: MenuAction): void {
    const item = this.items.find((el) => el.dataset.action === action)
    if (!item || item.disabled) return
    this.selectAction(action, false)
    if (action === 'campaign') {
      this.sound('select')
      this.handlePlay()
      return
    }
    this.sound('select')
    this.openSettings()
  }

  private sound(kind: MenuUiSound): void {
    this.onUiSound?.(kind)
  }

  private handlePlay(): void {
    this.hide()
    this.onPlay?.()
    if (prefersTouchInput()) return
    const target = this.pointerLockTarget
    if (target && typeof target.requestPointerLock === 'function') {
      const result = target.requestPointerLock()
      if (result && typeof (result as Promise<void>).then === 'function') {
        void (result as Promise<void>).catch(() => undefined)
      }
    }
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
