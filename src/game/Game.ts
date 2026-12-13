import * as THREE from 'three'
import { createRenderer, type ContextRecovery } from '../rendering/RendererSetup'
import type { PerformanceSettings } from '../rendering/PerformanceProfile'
import { createSkyAtmosphere } from '../world/SkyAtmosphere'
import { setupLighting } from '../world/Lighting'
import { buildHaloMission, haloHeight, type HaloWorld } from '../world/HaloMissionWorld'
import { raycastAABBs } from '../world/Raycast'
import { loadRingfallAssets, type RingfallAssets } from '../rendering/AssetLibrary'
import { HaloCampaign } from '../mission/HaloCampaign'
import { PlayerController } from '../player/PlayerController'
import { AudioManager } from '../audio/AudioManager'
import { DamageSystem } from '../combat/DamageSystem'
import { ProjectileManager } from '../weapons/Projectile'
import { WeaponSystem } from '../weapons/WeaponSystem'
import { EffectsManager } from '../vfx/EffectsManager'
import { EnemyManager } from '../enemies/EnemyManager'
import type { EnemyKind } from '../enemies/Enemy'

function enemyName(kind: EnemyKind): string {
  switch (kind) {
    case 'grunt':
      return 'Grunt'
    case 'jackal':
      return 'Jackal'
    case 'elite':
      return 'Elite'
    default: {
      const unknown: never = kind
      return unknown
    }
  }
}
import { HUD } from '../ui/HUD'
import { MainMenu } from '../ui/MainMenu'
import { TouchControls, prefersTouchInput } from '../ui/TouchControls'
import { FpsCounter } from '../ui/FpsCounter'
import { HaloCEMenuWorld } from '../ui/HaloCEMenuWorld'
import { applyEnvironmentMap } from '../rendering/EnvironmentMap'
import { GameSettings, type UserSettings } from '../settings/GameSettings'

const DEFAULT_SUBTITLE = 'Wake on the ring. Reach the landing zone.'

type ShotMode = 'menu' | 'lifeboat' | 'valley'

export class Game {
  private running = false
  private last = 0
  private footT = 0
  private readonly renderer
  private readonly sky
  private readonly lighting
  private readonly envRoot: THREE.Group
  private readonly world: HaloWorld
  private assets: RingfallAssets | null = null
  private roomEnv: { dispose: () => void } | null = null
  private readonly shotMode: ShotMode | null
  private readonly campaign: HaloCampaign
  private readonly player: PlayerController
  private readonly audio = new AudioManager()
  private readonly damage = new DamageSystem()
  private readonly projectiles: ProjectileManager
  private readonly effects: EffectsManager
  private readonly enemies: EnemyManager
  private readonly weapons: WeaponSystem
  private readonly hud: HUD
  private readonly menu: MainMenu
  private readonly ceMenu: HaloCEMenuWorld
  private statusEl: HTMLElement | null = null
  private readonly lookDir = new THREE.Vector3()
  private readonly rightDir = new THREE.Vector3()
  private readonly damageDir = new THREE.Vector3()
  private readonly spawnPos = new THREE.Vector3(0, 1.7, 22)
  private readonly projCenter = new THREE.Vector3()
  private readonly projHitPoint = new THREE.Vector3()
  private readonly projDir = new THREE.Vector3()
  private readonly upVec = new THREE.Vector3(0, 1, 0)
  private readonly seatPos = new THREE.Vector3()
  private spawnYaw = Math.PI
  private menuMusicStarted = false
  private pageHidden = false
  private readonly aimRay = new THREE.Raycaster()
  private finishHold = 0
  private crosshairTick = 0
  private hudSyncT = 0
  private perf: PerformanceSettings
  private readonly settings = new GameSettings()
  private readonly fpsCounter: FpsCounter
  private readonly container: HTMLElement
  private readonly touch: TouchControls
  private canvasEl: HTMLElement | null = null
  private startedChrome = false
  private visualsReady = false
  private shotHold = 0
  private frozen = false

  constructor(container: HTMLElement) {
    this.container = container
    this.shotMode = readShotMode()
    if (this.shotMode) {
      this.settings.applyPreset('ultra')
      this.settings.set({ autoOptimize: false, resolutionScale: 1, shadows: 'medium', ssao: true })
    }
    this.perf = this.settings.toPerformanceSettings()
    this.renderer = createRenderer(container, {
      performance: this.perf,
      autoDowngrade: this.settings.get().autoOptimize,
      onResize: () => this.syncChrome(),
      onRecover: (info) => this.onGraphicsRecovered(info),
    })
    if (this.perf.environmentMap) {
      this.roomEnv = applyEnvironmentMap(this.renderer.renderer, this.renderer.scene)
    }
    this.sky = createSkyAtmosphere(this.renderer.scene)
    this.lighting = setupLighting(this.renderer.scene, {
      lightShafts: this.perf.lightShafts,
      shadowMapSize: this.perf.shadowMapSize,
    })

    const env = buildHaloMission(this.renderer.scene)
    this.world = env
    this.envRoot = env.root
    this.player = new PlayerController(this.renderer.camera, this.renderer.renderer.domElement)
    this.player.setColliders(env.colliders)
    this.player.setGroundSampler(haloHeight)
    this.player.setWorldBounds(-30, 760, -48, 48)
    this.spawnPos.copy(env.playerSpawn.position)
    this.spawnYaw = env.playerSpawn.yaw
    this.player.resetTo(this.spawnPos, this.spawnYaw)

    this.projectiles = new ProjectileManager(this.renderer.scene)
    this.effects = new EffectsManager(this.renderer.scene)
    this.enemies = new EnemyManager(env.root, [], this.projectiles, this.effects, this.audio)
    this.enemies.groundAt = haloHeight

    this.weapons = new WeaponSystem(
      this.renderer.camera,
      this.audio,
      this.projectiles,
      this.effects,
      () => {
        const meshes = this.enemies.getMeshes()
        const extra = this.campaign?.extraMeshes() ?? []
        return extra.length ? meshes.concat(extra) : meshes
      },
      (id, dmg, point, head) => {
        if (this.campaign.damageProp(id, dmg)) {
          this.audio.hitmarker()
          this.hud.flashHitmarker(false)
          return
        }
        const foe = this.enemies.enemies.find((e) => e.id === id)
        const killed = this.enemies.damageEnemy(id, dmg, point, head)
        this.audio.hitmarker()
        this.hud.flashHitmarker(head)
        if (killed) {
          this.audio.enemyDeathAt(point)
          const name = foe ? enemyName(foe.kind) : 'Hostile'
          this.hud.pushKillFeed(head ? `${name} HEADSHOT` : name, this.weapons.def.name)
          this.audio.setMusicIntensity(Math.min(1, this.audioIntensity() + 0.15))
        }
      },
    )
    this.weapons.setWorldColliders(env.colliders)

    this.campaign = new HaloCampaign({
      world: env,
      player: this.player,
      camera: this.renderer.camera,
      enemies: this.enemies,
      weapons: this.weapons,
      damage: this.damage,
      effects: this.effects,
      audio: this.audio,
      projectiles: this.projectiles,
      setObjective: (text) => this.hud.setObjective(text),
      setSubtitle: (speaker, text) => this.hud.setSubtitle(speaker, text),
      clearSubtitle: () => this.hud.clearSubtitle(),
      setPrompt: (text) => this.hud.setPrompt(text),
      setGrenades: (n) => this.hud.setGrenades(n),
      setFade: (opacity) => this.hud.setFade(opacity),
      setHint: (text) => this.hud.setHint(text),
      showBanner: (text) => this.hud.showBanner(text),
    })

    this.ceMenu = new HaloCEMenuWorld(this.renderer.scene)
    this.hud = new HUD({ parent: container })
    this.fpsCounter = new FpsCounter(container)
    this.touch = new TouchControls(container, {
      setMove: (x, y) => this.player.setAnalogMove(x, y),
      addLook: (dx, dy) => this.player.applyLook(dx, dy),
      setFire: (down) => this.setTouchFire(down),
      setAim: (down) => {
        if (!this.campaign.driving) this.weapons.setAds(down)
      },
      setJump: (down) => this.player.setPadJump(down),
      use: () => {
        if (this.running && !this.menu.isVisible) this.campaign.interact()
      },
      reload: () => {
        if (this.running && !this.menu.isVisible) this.weapons.startReload()
      },
      grenade: () => this.throwGrenade(),
      swap: () => {
        if (this.running && !this.menu.isVisible) this.weapons.cycleWeapon(1)
      },
      turret: () => {
        if (this.running && !this.menu.isVisible) this.campaign.toggleGun()
      },
      pause: () => {
        if (this.running && this.damage.alive && !this.menu.isVisible) this.pauseToMenu()
      },
      onMode: () => this.syncChrome(),
    })
    this.menu = new MainMenu({
      parent: container,
      title: 'RINGFALL',
      subtitle: DEFAULT_SUBTITLE,
      settings: this.settings,
      onPlay: () => this.start(),
      onSettingsApply: () => this.applySettings(),
      onUiSound: (kind) => {
        void this.audio.resume()
        if (kind === 'move') this.audio.menuMove()
        else if (kind === 'select') this.audio.menuSelect()
        else this.audio.menuBack()
      },
      requestPointerLockTarget: this.renderer.renderer.domElement,
    })
    this.statusEl = this.menu.root.querySelector('.rf-menu-sub') as HTMLElement | null

    this.applySettings()
    this.enterMenuWorld()
    this.menu.setBusy('Loading the ring…')
    void this.enhance()

    this.damage.onDamage((e) => {
      if (e.toShield > 0) this.audio.shieldHit()
      if (e.shieldBroken) this.audio.shieldBreak()
      if (e.toHealth > 0) this.audio.shieldHit()
      this.damageDir.copy(e.source).sub(this.player.position)
      this.damageDir.y = 0
      if (this.damageDir.lengthSq() > 1e-6) {
        this.damageDir.normalize()
        this.player.getLookDirection(this.lookDir)
        this.lookDir.y = 0
        if (this.lookDir.lengthSq() < 1e-6) this.lookDir.set(0, 0, -1)
        else this.lookDir.normalize()
        this.rightDir.crossVectors(this.lookDir, this.upVec).normalize()
        const angle = Math.atan2(this.damageDir.dot(this.rightDir), this.damageDir.dot(this.lookDir))
        this.hud.showDamageDirection(angle)
      }
      this.effects.addTrauma(0.1)
      if (e.shieldBroken) {
        this.effects.spawnShieldRipple(this.player.position.clone())
      }
      this.audio.setMusicIntensity(Math.min(1, this.audioIntensity() + 0.35))
      this.audio.setMusicMode('combat')
    })

    this.bindInput()
    this.startedChrome = true
    this.syncChrome()
    const kickMusic = () => {
      if (this.menuMusicStarted) return
      this.menuMusicStarted = true
      void this.audio.resume().then(() => this.audio.setMusicMode('menu'))
    }
    window.addEventListener('pointerdown', kickMusic, { once: true })
    window.addEventListener('keydown', kickMusic, { once: true })

    document.addEventListener('visibilitychange', () => {
      this.pageHidden = document.hidden
      this.last = performance.now()
      if (document.hidden) this.audio.suspend()
      else void this.audio.resume()
    })

    this.last = performance.now()
    requestAnimationFrame((t) => this.frame(t))
  }

  private applySettings(_user?: UserSettings): void {
    this.perf = this.settings.toPerformanceSettings()
    const user = this.settings.get()
    this.renderer.applyPerformance(this.perf)
    this.renderer.setAutoDowngrade(user.autoOptimize)
    this.lighting.setShadowMapSize(this.perf.shadowMapSize)
    this.lighting.setLightShaftsEnabled(this.perf.lightShafts)
    this.audio.setMasterVolume(user.masterVolume)
    this.audio.setSfxVolume(user.sfxVolume)
    this.fpsCounter.setVisible(user.showFps)
    this.applyEnvironment()
    if (this.running && !this.menu.isVisible) {
      this.lighting.lightShafts.visible = this.perf.lightShafts && this.lighting.lightShaftsEnabled
    }
  }

  private applyEnvironment(): void {
    if (!this.assets) return
    const scene = this.renderer.scene
    if (this.perf.environmentMap) {
      if (this.roomEnv) {
        this.roomEnv.dispose()
        this.roomEnv = null
      }
      scene.environment = this.assets.envMap
      scene.environmentIntensity = this.menu.isVisible ? 0.5 : 0.28
      return
    }
    scene.environment = null
  }

  private async enhance(): Promise<void> {
    try {
      const assets = await loadRingfallAssets(this.renderer.renderer)
      this.assets = assets
      this.applyEnvironment()
      this.world.dress(assets)
      this.ceMenu.dress(assets)
    } catch (err) {
      console.error('Ringfall asset library failed to load', err)
    } finally {
      this.menu.setBusy(null)
      this.visualsReady = true
      this.frameShot()
    }
  }

  /** Headless framing for before/after shots. Pointer lock is not required. */
  private frameShot(): void {
    if (this.shotMode !== 'lifeboat' && this.shotMode !== 'valley') return
    this.start()
    if (this.shotMode === 'valley') {
      const x = 38
      const z = -9
      const y = haloHeight(x, z) + 1.7
      this.player.resetTo(new THREE.Vector3(x, y, z), -Math.PI / 2)
      this.renderer.camera.rotation.x = -0.08
    }
  }

  private pauseToMenu() {
    this.weapons.setFiring(false)
    this.weapons.setAds(false)
    this.campaign.setTrigger(false)
    this.audio.setEngine(0)
    this.hud.setPointerLockHint(false)
    this.touch.setGameplay(false)
    this.enterMenuWorld()
    this.menu.show()
    this.hud.hide()
    this.audio.setMusicMode('menu')
  }

  private enterMenuWorld() {
    this.ceMenu.show()
    this.envRoot.visible = false
    this.sky.sky.visible = false
    this.lighting.lightShafts.visible = false
    this.weapons.group.visible = false
    this.renderer.setBloom(0.32)
    this.applyEnvironment()
    this.renderer.setPointerCapture(false)
  }

  private enterGameplayWorld() {
    this.ceMenu.hide()
    this.envRoot.visible = true
    this.sky.sky.visible = true
    this.lighting.lightShafts.visible = this.perf.lightShafts && this.lighting.lightShaftsEnabled
    this.weapons.group.visible = true
    this.renderer.setBloom(this.perf.enableBloom ? 0.1 : 0)
    this.applyEnvironment()
    this.renderer.camera.fov = 75
    this.renderer.camera.updateProjectionMatrix()
    this.renderer.setPointerCapture(true)
  }

  private resetMatch(): void {
    this.damage.reset()
    this.effects.resetTrauma()
    this.projectiles.clear()
    this.enemies.reset()
    this.weapons.reset()
    const ground = haloHeight(this.spawnPos.x, this.spawnPos.z)
    this.spawnPos.y = ground + 1.7
    this.player.resetTo(this.spawnPos, this.spawnYaw)
    this.footT = 0
    this.finishHold = 0
    this.crosshairTick = 0
    this.hudSyncT = 0
    if (this.statusEl) this.statusEl.textContent = DEFAULT_SUBTITLE
  }

  private audioIntensity(): number {
    const alive = this.enemies.enemies
    let aliveCount = 0
    let nearest = Infinity
    for (const e of alive) {
      if (!e.alive) continue
      aliveCount++
      nearest = Math.min(nearest, e.group.position.distanceTo(this.player.position))
    }
    if (aliveCount === 0) return 0
    const proximity = THREE.MathUtils.clamp(1 - nearest / 35, 0, 1)
    return THREE.MathUtils.clamp(aliveCount / 10 + proximity * 0.5, 0, 1)
  }

  private bindInput() {
    this.bindCanvas(this.renderer.renderer.domElement)
    window.addEventListener('mouseup', (e) => {
      if (this.touch.isEnabled) return
      if (e.button === 0) {
        this.weapons.setFiring(false)
        this.campaign.setTrigger(false)
      }
      if (e.button === 2) this.weapons.setAds(false)
    })
    window.addEventListener('keydown', (e) => {
      if (!this.running || this.menu.isVisible) return
      if (e.code === 'Escape' || e.key === 'Escape') {
        e.preventDefault()
        if (this.damage.alive) {
          if (this.player.locked) document.exitPointerLock()
          this.pauseToMenu()
        }
        return
      }
      if (e.repeat) return
      if (e.code === 'KeyR') this.weapons.startReload()
      if (e.code === 'Digit1') this.weapons.switchSlot(0)
      if (e.code === 'Digit2') this.weapons.switchSlot(1)
      if (e.code === 'KeyQ') this.weapons.cycleWeapon(-1)
      if (e.code === 'KeyE') this.campaign.interact()
      if (e.code === 'KeyF') this.campaign.toggleGun()
      if (e.code === 'KeyG') {
        this.player.getLookDirection(this.lookDir)
        this.campaign.throwGrenade(this.player.position, this.lookDir)
      }
    })
  }

  private bindCanvas(el: HTMLElement): void {
    if (this.canvasEl) {
      this.canvasEl.removeEventListener('mousedown', this.onCanvasMouseDown)
      this.canvasEl.removeEventListener('contextmenu', this.onCanvasMenu)
      this.canvasEl.removeEventListener('click', this.onCanvasClick)
      this.canvasEl.removeEventListener('wheel', this.onCanvasWheel)
    }
    this.canvasEl = el
    el.addEventListener('mousedown', this.onCanvasMouseDown)
    el.addEventListener('contextmenu', this.onCanvasMenu)
    el.addEventListener('click', this.onCanvasClick)
    el.addEventListener('wheel', this.onCanvasWheel, { passive: true })
    this.player.attachDomElement(el)
    this.menu.setPointerLockTarget(el)
  }

  private readonly onCanvasMouseDown = (e: MouseEvent) => {
    if (this.touch.isEnabled) return
    if (!this.running || !this.damage.alive) return
    if (!this.player.locked) {
      this.player.lock()
      return
    }
    if (e.button === 0) {
      this.weapons.setFiring(!this.campaign.blocksWeapons)
      this.campaign.setTrigger(true)
    }
    if (e.button === 2 && !this.campaign.driving) this.weapons.setAds(true)
  }

  private readonly onCanvasMenu = (e: Event) => {
    e.preventDefault()
  }

  private readonly onCanvasClick = () => {
    if (this.touch.isEnabled) return
    if (this.running && this.damage.alive && !this.player.locked && !this.menu.isVisible) {
      this.player.lock()
    }
  }

  private readonly onCanvasWheel = (e: WheelEvent) => {
    if (!this.player.locked) return
    this.weapons.cycleWeapon(e.deltaY > 0 ? 1 : -1)
  }

  private setTouchFire(down: boolean): void {
    if (!this.running || !this.damage.alive || this.menu.isVisible) {
      this.weapons.setFiring(false)
      this.campaign.setTrigger(false)
      return
    }
    const fire = down && !this.campaign.blocksWeapons
    this.weapons.setFiring(fire)
    this.campaign.setTrigger(down)
  }

  private throwGrenade(): void {
    if (!this.running || this.menu.isVisible) return
    this.player.getLookDirection(this.lookDir)
    this.campaign.throwGrenade(this.player.position, this.lookDir)
  }

  private syncChrome(): void {
    if (!this.startedChrome) return
    const narrow = window.matchMedia('(max-width: 900px)').matches
    const touch = prefersTouchInput() || this.touch.isEnabled
    if (touch) this.touch.setEnabled(true)
    this.hud.setCompact(narrow)
    this.hud.setTouchLayout(this.touch.isEnabled)
    this.container.classList.toggle('rf-portrait', narrow && window.innerHeight > window.innerWidth)
  }

  private onGraphicsRecovered(info: ContextRecovery): void {
    this.perf = info.performance
    try {
      this.lighting.setShadowMapSize(info.performance.shadowMapSize)
      this.lighting.setLightShaftsEnabled(info.performance.lightShafts)
    } catch (err) {
      console.error('Lighting reset after context recovery failed', err)
    }
    this.bindCanvas(info.canvas)
    if (this.running && !this.menu.isVisible) {
      this.renderer.setPointerCapture(true)
      this.lighting.lightShafts.visible = info.performance.lightShafts
    }
  }

  start() {
    void this.audio.resume()
    this.audio.ui()
    this.resetMatch()
    this.running = true
    this.menu.hide()
    this.hud.show()
    this.enterGameplayWorld()
    this.syncHud()
    this.campaign.begin()
    this.audio.setMusicMode('explore')
    this.audio.setMusicIntensity(0.15)
    this.touch.setGameplay(true)
    if (this.touch.isEnabled) {
      this.hud.setHint('Stick move · Drag look · Fire · Use · Frag')
    } else {
      this.player.lock()
    }
    this.renderer.camera.position.copy(this.player.position)
    this.renderer.camera.rotation.set(0, this.spawnYaw, 0)
  }

  private updateCrosshairTarget(): void {
    this.crosshairTick += 1
    if (this.crosshairTick % this.perf.crosshairRayInterval !== 0) return
    this.player.getLookDirection(this.lookDir)
    this.aimRay.set(this.player.position, this.lookDir)
    this.aimRay.far = 140
    const hits = this.aimRay.intersectObjects(this.enemies.getMeshes(), true)
    let overEnemy = false
    if (hits.length > 0) {
      let cur: THREE.Object3D | null = hits[0]!.object
      while (cur) {
        if (cur.userData?.enemyId) {
          overEnemy = true
          break
        }
        cur = cur.parent
      }
    }
    this.hud.setOverEnemy(overEnemy)
  }

  private syncHud(): void {
    this.hud.setVitals({
      health: this.damage.health,
      maxHealth: this.damage.maxHealth,
      shields: this.damage.shield,
      maxShields: this.damage.maxShield,
    })
    const a = this.weapons.ammoState
    const energy = this.weapons.current === 'plasma' || this.weapons.current === 'prifle'
    this.hud.setWeapon({
      name: this.weapons.def.name,
      ammo: Math.floor(a.mag),
      reserve: a.reserve,
      isEnergy: energy,
      heat: energy ? a.mag / 100 : undefined,
    })
    this.hud.setADS(this.weapons.ads)
    this.hud.setHeat(this.weapons.bloom / Math.max(this.weapons.def.maxBloom, 0.001))
    this.hud.setReticleVisible(this.campaign.showReticle)
    this.pushTacticalHud()
  }

  private pushTacticalHud(): void {
    this.player.getLookDirection(this.lookDir)
    this.lookDir.y = 0
    if (this.lookDir.lengthSq() < 1e-6) this.lookDir.set(0, 0, -1)
    else this.lookDir.normalize()
    this.rightDir.crossVectors(this.lookDir, this.upVec).normalize()
    this.hud.setWaypoint(this.campaign.waypointAngle(this.player.position, this.lookDir, this.rightDir))
    this.hud.setRadar(this.campaign.radarBlips(this.player.position, this.lookDir, this.rightDir))
  }

  private frame(now: number) {
    if (this.frozen) return
    try {
      this.tick(now)
    } catch (err) {
      console.error(err)
      this.renderer.noteRenderFailure(err)
      this.last = performance.now()
    } finally {
      if (!this.frozen) requestAnimationFrame((t) => this.frame(t))
    }
  }

  private tick(now: number) {
    if (this.pageHidden) {
      this.last = now
      return
    }
    if (!this.renderer.serviceContext()) {
      this.container.classList.add('rf-gl-lost')
      this.last = now
      return
    }
    this.container.classList.remove('rf-gl-lost')

    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now

    this.audio.updateMusic(dt)

    const inGameplay = this.running && this.damage.alive && !this.menu.isVisible

    if (!inGameplay) {
      this.ceMenu.updateCamera(this.renderer.camera, dt)
    } else {
      this.lighting.update(dt, this.player.position)
      this.sky.update(this.renderer.camera)
    }

    if (inGameplay) {
      const seated = this.campaign.driving
      if (!seated && !this.campaign.finished) this.player.update(dt)
      this.player.getLookDirection(this.lookDir)
      this.campaign.update(dt, this.lookDir)
      if (seated) {
        const seat = this.campaign.ridePosition(this.seatPos)
        if (seat) {
          this.player.position.copy(seat)
          this.player.velocity.set(0, 0, 0)
          this.renderer.camera.position.copy(seat)
        }
      }
      this.player.getLookDirection(this.lookDir)
      this.audio.setListener(this.renderer.camera.position, this.lookDir)

      const moving =
        !seated &&
        (this.player.keys.forward ||
          this.player.keys.back ||
          this.player.keys.left ||
          this.player.keys.right)

      this.hud.setPointerLockHint(!this.shotMode && !this.touch.isEnabled && !this.player.locked)
      this.weapons.group.visible = !seated
      if (this.campaign.blocksWeapons) this.weapons.setFiring(false)

      const aiming = this.player.locked || this.touch.isEnabled
      if (aiming && !this.campaign.blocksWeapons) {
        this.weapons.update(dt, moving, this.player.grounded)
        this.updateCrosshairTarget()
      } else {
        this.weapons.setFiring(false)
        this.weapons.setAds(false)
      }

      this.damage.update(dt)
      this.enemies.update(dt, this.player.position)
      this.projectiles.update(dt)
      this.hearWorldProjectiles()
      this.resolveProjectileHits()
      this.effects.update(dt)
      if (this.player.locked || this.touch.isEnabled) {
        this.effects.applyShakeToCamera(this.renderer.camera, dt)
      }
      this.hud.update(dt)
      this.pushTacticalHud()

      this.hudSyncT += dt
      if (this.hudSyncT >= this.perf.hudSyncInterval) {
        this.hudSyncT = 0
        this.syncHud()
      }

      const heat = this.audioIntensity()
      if (!this.campaign.finished) {
        this.audio.setMusicIntensity(heat)
        if (heat > 0.35) this.audio.setMusicMode('combat')
        else if (heat < 0.15) this.audio.setMusicMode('explore')
      }

      if (moving && this.player.grounded) {
        this.footT += dt * (this.player.keys.sprint ? 2.2 : 1.6)
        if (this.footT > 1) {
          this.footT = 0
          this.audio.footstep(this.player.keys.sprint)
        }
      }
    } else {
      this.effects.update(dt)
    }

    if (!this.damage.alive && this.running && !this.menu.isVisible) {
      this.weapons.setFiring(false)
      this.campaign.setTrigger(false)
      this.damage.reset()
      this.campaign.respawn()
      this.audio.setMusicMode('explore')
      this.audio.setMusicIntensity(0.2)
    }

    if (this.campaign.finished && this.running) {
      this.finishHold += dt
      if (this.finishHold > 7) {
        this.running = false
        this.pauseToMenu()
        if (this.statusEl) this.statusEl.textContent = 'Mission complete. Welcome to Halo.'
      }
    } else {
      this.finishHold = 0
    }

    if (this.shotMode && this.running) {
      this.hud.setFade(0)
      this.hud.clearBanner()
    }
    this.renderer.render(dt)
    this.fpsCounter.update(dt)
    this.settleShot()
  }

  /** Headless captures stall if the composer keeps rendering. Hold a few frames, then stop. */
  private settleShot(): void {
    if (!this.shotMode || !this.visualsReady || this.frozen) return
    this.shotHold += 1
    const needed = this.running ? 5 : 8
    if (this.shotHold < needed) return
    this.frozen = true
    this.container.dataset.shot = 'ready'
  }

  private hearWorldProjectiles() {
    for (const p of this.projectiles.projectiles) {
      if (!p.alive || p.fromPlayer || p.heard) continue
      p.heard = true
      this.audio.plasmaFireAt(p.mesh.position)
    }
  }

  private resolveProjectileHits() {
    const playerPos = this.player.position
    const colliders = this.world.colliders
    for (const p of this.projectiles.projectiles) {
      if (!p.alive) continue

      // Stop bolts on cover / walls before entity proximity checks.
      this.projDir.subVectors(p.mesh.position, p.lastPosition)
      const travel = this.projDir.length()
      if (travel > 1e-6) {
        this.projDir.multiplyScalar(1 / travel)
        const wallT = raycastAABBs(p.lastPosition, this.projDir, travel + p.radius, colliders)
        if (wallT <= travel + p.radius) {
          this.projHitPoint.copy(p.lastPosition).addScaledVector(this.projDir, wallT)
          p.alive = false
          this.effects.spawnPlasmaImpact(this.projHitPoint, this.upVec)
          continue
        }
      }

      if (p.fromPlayer) {
        for (const e of this.enemies.enemies) {
          if (!e.alive) continue
          this.projCenter.copy(e.group.position).setY(e.group.position.y + 1)
          if (p.mesh.position.distanceToSquared(this.projCenter) < 1.21) {
            this.projHitPoint.copy(p.mesh.position)
            const killed = this.enemies.damageEnemy(e.id, p.damage, this.projHitPoint, false)
            this.audio.hitmarker()
            this.hud.flashHitmarker(false)
            if (killed) {
              this.audio.enemyDeathAt(e.group.position)
              this.hud.pushKillFeed('HOSTILE', 'Plasma')
            }
            p.alive = false
            this.effects.spawnPlasmaImpact(this.projHitPoint, this.upVec)
            break
          }
        }
      } else if (p.mesh.position.distanceToSquared(playerPos) < 1.44) {
        this.projHitPoint.copy(p.mesh.position)
        this.damage.applyDamage(p.damage, this.projHitPoint)
        p.alive = false
        this.effects.spawnPlasmaImpact(this.projHitPoint, this.upVec)
      }
    }
  }
}

function readShotMode(): ShotMode | null {
  const shot = new URLSearchParams(location.search).get('shot')
  switch (shot) {
    case 'menu':
    case 'lifeboat':
    case 'valley':
      return shot
    default:
      return null
  }
}
