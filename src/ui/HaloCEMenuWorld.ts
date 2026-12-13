import * as THREE from 'three'
import { dressStandard, type RingfallAssets, type TextureSet } from '../rendering/AssetLibrary'

/**
 * Slot A title backdrop — classic CE distant orbital establishing shot.
 * One thin continuous Installation-04-style ring as a graceful arc,
 * Threshold large in frame, slow gentle camera orbit.
 * Scale and atmosphere over busy geometry. No second ring.
 * Original procedural meshes + Poly Haven CC0 only.
 */
export class HaloCEMenuWorld {
  readonly root = new THREE.Group()
  private readonly ringPivot = new THREE.Group()
  private readonly stars: THREE.Points
  private readonly nebula: THREE.Mesh
  private readonly planet: THREE.Mesh
  private torusMesh: THREE.Mesh | null = null
  private innerBand: THREE.Mesh | null = null
  private readonly fill: THREE.AmbientLight
  private readonly hemi: THREE.HemisphereLight
  private readonly keyLight: THREE.DirectionalLight
  private readonly rimLight: THREE.DirectionalLight
  private readonly planetFill: THREE.DirectionalLight
  private elapsed = 0
  private prevFog: THREE.Fog | THREE.FogExp2 | null = null
  private prevBackground: THREE.Color | THREE.Texture | null = null
  private active = false

  constructor(private scene: THREE.Scene) {
    this.root.name = 'HaloCEMenuWorld'
    this.root.visible = false

    // Soft deep-space fill — atmosphere first, not hard spotlights
    this.fill = new THREE.AmbientLight(0x0c1424, 0.28)
    this.root.add(this.fill)
    this.hemi = new THREE.HemisphereLight(0x243858, 0x020408, 0.42)
    this.root.add(this.hemi)
    this.keyLight = new THREE.DirectionalLight(0xb8ecff, 1.15)
    this.keyLight.position.set(60, 38, -30)
    this.root.add(this.keyLight)
    this.rimLight = new THREE.DirectionalLight(0xffe4c4, 0.38)
    this.rimLight.position.set(-45, 8, 25)
    this.root.add(this.rimLight)
    this.planetFill = new THREE.DirectionalLight(0xd49858, 0.7)
    this.planetFill.position.set(-35, -25, 8)
    this.root.add(this.planetFill)

    this.stars = this.buildStars()
    this.root.add(this.stars)

    this.nebula = this.buildNebula()
    this.nebula.position.set(48, 36, -95)
    this.nebula.scale.setScalar(1.5)
    this.root.add(this.nebula)

    // Threshold — large gas giant, lower-left hero mass (CE establishing)
    this.planet = this.buildGasGiant()
    this.planet.position.set(-52, -42, -62)
    this.planet.scale.setScalar(2.05)
    this.root.add(this.planet)

    this.ringPivot.add(this.buildRing())
    // Thin ring as one graceful arc across the right/upper frame (not encircling)
    this.ringPivot.position.set(14, 4, -18)
    this.ringPivot.rotation.x = 1.12
    this.ringPivot.rotation.y = -0.95
    this.ringPivot.rotation.z = 0.35
    this.root.add(this.ringPivot)

    scene.add(this.root)
  }

  show(): void {
    if (this.active) return
    this.active = true
    this.root.visible = true
    this.prevFog = (this.scene.fog as THREE.Fog | THREE.FogExp2 | null) ?? null
    this.prevBackground = this.scene.background as THREE.Color | THREE.Texture | null
    this.scene.fog = null
    this.scene.background = new THREE.Color(0x010208)
  }

  hide(): void {
    if (!this.active) return
    this.active = false
    this.root.visible = false
    this.scene.fog = this.prevFog
    this.scene.background = this.prevBackground
  }

  get isActive() {
    return this.active
  }

  /**
   * Slow gentle distant orbit — establishing shot of ring + Threshold,
   * not a close fly-along of ring segments.
   */
  updateCamera(camera: THREE.PerspectiveCamera, dt: number): void {
    this.elapsed += dt
    this.ringPivot.rotation.y += dt * 0.028
    this.planet.rotation.y += dt * 0.008
    this.stars.rotation.y += dt * 0.0012
    this.nebula.rotation.z += dt * 0.006

    const t = this.elapsed * 0.055
    // Distant establishing vantage — gentle drift, ring as a wide arc
    camera.position.set(
      10 + Math.cos(t) * 4.2,
      6.5 + Math.sin(t * 0.5) * 1.1,
      26 + Math.sin(t * 0.35) * 2.4,
    )
    // Frame Threshold lower-left with the ring curve filling the right
    camera.lookAt(-6, -6, -24)
    const nextFov = THREE.MathUtils.damp(camera.fov, 48, 3.2, dt)
    if (Math.abs(camera.fov - nextFov) > 0.04) {
      camera.fov = nextFov
      camera.updateProjectionMatrix()
    }
  }

  /** Apply Poly Haven CC0 surfaces once the library finishes streaming. */
  dress(assets: RingfallAssets): void {
    if (this.torusMesh) {
      const mat = this.torusMesh.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.concrete, 3, 56), {
        color: 0xffffff,
        metalness: 0.68,
        roughness: 0.4,
        envMapIntensity: 1.05,
        emissiveIntensity: 0.03,
        normalScale: 0.55,
      })
    }
    if (this.innerBand) {
      const mat = this.innerBand.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.grass, 2, 40), {
        color: 0xffffff,
        metalness: 0.04,
        roughness: 0.9,
        envMapIntensity: 0.4,
        emissiveIntensity: 0.07,
        normalScale: 0.7,
      })
    }
  }

  dispose(): void {
    this.hide()
    this.scene.remove(this.root)
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const mat = mesh.material
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else if (mat) (mat as THREE.Material).dispose()
    })
  }

  private buildStars(): THREE.Points {
    const count = 4200
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const r = 100 + Math.random() * 280
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
      positions[i * 3 + 2] = r * Math.cos(phi)
      const teal = Math.random() > 0.88
      const c = 0.6 + Math.random() * 0.4
      colors[i * 3] = teal ? c * 0.65 : c
      colors[i * 3 + 1] = teal ? c * 0.95 : c * 0.9
      colors[i * 3 + 2] = 1
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.32,
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    )
  }

  /** Soft teal/cyan nebula — CE upper-right key motif (original). */
  private buildNebula(): THREE.Mesh {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')!
    const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 128)
    g.addColorStop(0, 'rgba(230, 255, 255, 0.9)')
    g.addColorStop(0.2, 'rgba(100, 210, 235, 0.5)')
    g.addColorStop(0.5, 'rgba(30, 100, 160, 0.18)')
    g.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 22; i++) {
      const x = 70 + Math.random() * 110
      const y = 70 + Math.random() * 110
      const rg = ctx.createRadialGradient(x, y, 0, x, y, 10 + Math.random() * 18)
      rg.addColorStop(0, `rgba(160, 230, 255, ${0.1 + Math.random() * 0.2})`)
      rg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = rg
      ctx.fillRect(0, 0, 256, 256)
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), mat)
    mesh.renderOrder = -1
    return mesh
  }

  private buildGasGiant(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(32, 64, 40)
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 256
    const ctx = canvas.getContext('2d')!
    const bands = [
      ['#5a3014', 0],
      ['#9a5024', 0.12],
      ['#c87838', 0.22],
      ['#7a3818', 0.34],
      ['#d49850', 0.44],
      ['#a85828', 0.56],
      ['#e8b870', 0.66],
      ['#8a4820', 0.8],
      ['#4a200c', 1],
    ] as const
    for (let i = 0; i < bands.length - 1; i++) {
      const y0 = bands[i]![1] * 256
      const y1 = bands[i + 1]![1] * 256
      const grd = ctx.createLinearGradient(0, y0, 0, y1)
      grd.addColorStop(0, bands[i]![0])
      grd.addColorStop(1, bands[i + 1]![0])
      ctx.fillStyle = grd
      ctx.fillRect(0, y0, 512, y1 - y0 + 1)
    }
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(255, 215, 170, ${0.025 + Math.random() * 0.06})`
      ctx.beginPath()
      ctx.ellipse(
        Math.random() * 512,
        Math.random() * 256,
        28 + Math.random() * 80,
        2.5 + Math.random() * 7,
        0,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshStandardMaterial({
      map,
      roughness: 0.96,
      metalness: 0,
      emissive: 0x3a1608,
      emissiveIntensity: 0.2,
    })
    const mesh = new THREE.Mesh(geo, mat)
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(33.1, 32, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffb070,
        transparent: true,
        opacity: 0.11,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    )
    mesh.add(atmo)
    return mesh
  }

  /**
   * Single thin continuous ring — exterior shell + interior band only.
   * No additive glow torus, no dashed emissive plate arc (reads as a 2nd ring).
   */
  private buildRing(): THREE.Group {
    const g = new THREE.Group()
    // High major / modest tube = distant Installation-04 proportions (readable band, not a wire)
    const major = 28
    const tube = 0.62

    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(major, tube, 24, 360),
      new THREE.MeshStandardMaterial({
        color: 0x4a5562,
        metalness: 0.7,
        roughness: 0.4,
        emissive: 0x0a1016,
        emissiveIntensity: 0.1,
      }),
    )
    this.torusMesh = torus
    g.add(torus)

    // Interior livable band — same ring body, terrain facing center
    const inner = new THREE.Mesh(
      new THREE.TorusGeometry(major, tube * 0.55, 18, 360),
      new THREE.MeshStandardMaterial({
        color: 0x3a6848,
        metalness: 0.05,
        roughness: 0.88,
        emissive: 0x183020,
        emissiveIntensity: 0.22,
      }),
    )
    inner.scale.set(0.988, 0.988, 0.988)
    this.innerBand = inner
    g.add(inner)

    return g
  }
}

function tiled(set: TextureSet, repeatU: number, repeatV: number): TextureSet {
  const clone = (tex: THREE.Texture): THREE.Texture => {
    const next = tex.clone()
    next.wrapS = THREE.RepeatWrapping
    next.wrapT = THREE.RepeatWrapping
    next.repeat.set(repeatU, repeatV)
    next.needsUpdate = true
    return next
  }
  return { map: clone(set.map), normal: clone(set.normal), rough: clone(set.rough) }
}
