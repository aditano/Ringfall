import * as THREE from 'three'
import { dressStandard, type RingfallAssets, type TextureSet } from '../rendering/AssetLibrary'

/**
 * Halo: Combat Evolved–inspired title backdrop.
 * Orbital fly-around of Installation 04: ring interior + exterior shell,
 * Threshold (gas giant), starfield, and a teal nebula key light.
 * Matches CE menu composition (Halopedia / MobyGames reference) —
 * not a ground vista. Original procedural geometry + Poly Haven only.
 */
export class HaloCEMenuWorld {
  readonly root = new THREE.Group()
  private readonly ringPivot = new THREE.Group()
  private readonly stars: THREE.Points
  private readonly nebula: THREE.Mesh
  private readonly planet: THREE.Mesh
  private torusMesh: THREE.Mesh | null = null
  private innerBand: THREE.Mesh | null = null
  private readonly plates: THREE.Mesh[] = []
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

    // Deep space — cool fill, teal nebula key (CE top-right light)
    this.fill = new THREE.AmbientLight(0x0a1220, 0.22)
    this.root.add(this.fill)
    this.hemi = new THREE.HemisphereLight(0x1a4060, 0x020408, 0.35)
    this.root.add(this.hemi)
    this.keyLight = new THREE.DirectionalLight(0xa8e8ff, 1.35)
    this.keyLight.position.set(55, 40, -25)
    this.root.add(this.keyLight)
    this.rimLight = new THREE.DirectionalLight(0xffe0b8, 0.45)
    this.rimLight.position.set(-40, 10, 30)
    this.root.add(this.rimLight)
    this.planetFill = new THREE.DirectionalLight(0xd4a060, 0.55)
    this.planetFill.position.set(-30, -20, 10)
    this.root.add(this.planetFill)

    this.stars = this.buildStars()
    this.root.add(this.stars)

    this.nebula = this.buildNebula()
    this.nebula.position.set(42, 32, -85)
    this.nebula.scale.setScalar(1.35)
    this.root.add(this.nebula)

    // Threshold — large gas giant occupying lower-left like the CE shot
    this.planet = this.buildGasGiant()
    this.planet.position.set(-42, -32, -48)
    this.planet.scale.setScalar(1.55)
    this.root.add(this.planet)

    this.ringPivot.add(this.buildRing())
    // Frame as a massive thin curve filling the shot (CE composition)
    this.ringPivot.position.set(2, -1, -12)
    this.ringPivot.rotation.x = 1.05
    this.ringPivot.rotation.y = -0.55
    this.ringPivot.rotation.z = 0.28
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
   * Slow orbital fly-around — camera moves about the ring showing
   * interior band, exterior shell, and Threshold (CE menu behavior).
   */
  updateCamera(camera: THREE.PerspectiveCamera, dt: number): void {
    this.elapsed += dt
    this.ringPivot.rotation.y += dt * 0.045
    this.planet.rotation.y += dt * 0.01
    this.stars.rotation.y += dt * 0.0018
    this.nebula.rotation.z += dt * 0.008

    const t = this.elapsed * 0.1
    // Close fly-around: ring reads as a huge curve, not a distant donut
    camera.position.set(
      6 + Math.cos(t) * 3.5,
      5 + Math.sin(t * 0.6) * 1.8,
      11 + Math.sin(t * 0.45) * 2.2,
    )
    const look = this.ringPivot.position
    camera.lookAt(look.x - 4, look.y + 0.5, look.z - 6)
    const nextFov = THREE.MathUtils.damp(camera.fov, 50, 3.5, dt)
    if (Math.abs(camera.fov - nextFov) > 0.04) {
      camera.fov = nextFov
      camera.updateProjectionMatrix()
    }
  }

  /** Apply Poly Haven CC0 surfaces once the library finishes streaming. */
  dress(assets: RingfallAssets): void {
    if (this.torusMesh) {
      const mat = this.torusMesh.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.concrete, 4, 48), {
        color: 0xffffff,
        metalness: 0.72,
        roughness: 0.36,
        envMapIntensity: 1.2,
        emissiveIntensity: 0.04,
        normalScale: 0.65,
      })
    }
    if (this.innerBand) {
      const mat = this.innerBand.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.grass, 3, 36), {
        color: 0xffffff,
        metalness: 0.04,
        roughness: 0.88,
        envMapIntensity: 0.45,
        emissiveIntensity: 0.08,
        normalScale: 0.75,
      })
    }
    for (const plate of this.plates) {
      const mat = plate.material as THREE.MeshStandardMaterial
      const lit = mat.emissiveIntensity > 0.1
      dressStandard(mat, lit ? assets.forerunner : assets.concrete, {
        color: 0xffffff,
        metalness: lit ? 0.82 : 0.55,
        roughness: lit ? 0.28 : 0.45,
        envMapIntensity: 1.1,
        emissiveIntensity: lit ? 0.55 : 0.02,
        normalScale: 0.6,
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
    const count = 3500
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const r = 90 + Math.random() * 260
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
      positions[i * 3 + 2] = r * Math.cos(phi)
      const teal = Math.random() > 0.82
      const c = 0.65 + Math.random() * 0.35
      colors[i * 3] = teal ? c * 0.7 : c
      colors[i * 3 + 1] = teal ? c * 0.95 : c * 0.92
      colors[i * 3 + 2] = 1
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.38,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    )
  }

  /** Soft teal nebula bloom — CE top-right light motif (original, not ripped art). */
  private buildNebula(): THREE.Mesh {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')!
    const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 128)
    g.addColorStop(0, 'rgba(220, 250, 255, 0.95)')
    g.addColorStop(0.25, 'rgba(120, 220, 240, 0.55)')
    g.addColorStop(0.55, 'rgba(40, 120, 180, 0.22)')
    g.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 30; i++) {
      const x = 80 + Math.random() * 100
      const y = 80 + Math.random() * 100
      const rg = ctx.createRadialGradient(x, y, 0, x, y, 12 + Math.random() * 20)
      rg.addColorStop(0, `rgba(180, 240, 255, ${0.15 + Math.random() * 0.25})`)
      rg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = rg
      ctx.fillRect(0, 0, 256, 256)
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), mat)
    mesh.renderOrder = -1
    return mesh
  }

  private buildGasGiant(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(28, 64, 40)
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 256
    const ctx = canvas.getContext('2d')!
    const bands = [
      ['#6a3818', 0],
      ['#a85828', 0.1],
      ['#c87840', 0.2],
      ['#8a4020', 0.32],
      ['#d4924a', 0.42],
      ['#b06030', 0.55],
      ['#e8b878', 0.65],
      ['#905028', 0.78],
      ['#5a2810', 1],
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
    for (let i = 0; i < 50; i++) {
      ctx.fillStyle = `rgba(255, 210, 160, ${0.03 + Math.random() * 0.07})`
      ctx.beginPath()
      ctx.ellipse(Math.random() * 512, Math.random() * 256, 30 + Math.random() * 70, 3 + Math.random() * 8, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshStandardMaterial({
      map,
      roughness: 0.95,
      metalness: 0,
      emissive: 0x3a1808,
      emissiveIntensity: 0.18,
    })
    const mesh = new THREE.Mesh(geo, mat)
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(28.8, 32, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffb070,
        transparent: true,
        opacity: 0.12,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    )
    mesh.add(atmo)
    return mesh
  }

  private buildRing(): THREE.Group {
    const g = new THREE.Group()
    // Thin band relative to diameter — CE Installation 04 proportions
    const major = 20
    const tube = 0.52

    // Exterior shell — dark segmented metal
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(major, tube, 24, 256),
      new THREE.MeshStandardMaterial({
        color: 0x4a5564,
        metalness: 0.72,
        roughness: 0.38,
        emissive: 0x0c1218,
        emissiveIntensity: 0.14,
      }),
    )
    this.torusMesh = torus
    g.add(torus)

    // Interior livable band — terrain facing the ring center
    const inner = new THREE.Mesh(
      new THREE.TorusGeometry(major, tube * 0.62, 18, 256),
      new THREE.MeshStandardMaterial({
        color: 0x3a6a48,
        metalness: 0.06,
        roughness: 0.85,
        emissive: 0x1a3824,
        emissiveIntensity: 0.32,
      }),
    )
    // Slightly inset so the green face reads as the inner surface
    inner.scale.set(0.992, 0.992, 0.992)
    this.innerBand = inner
    g.add(inner)

    // Segment lights flush on the inner face (not floating debris)
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2
      const lit = i % 5 === 0
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.06, 0.55),
        new THREE.MeshStandardMaterial({
          color: 0x3a4550,
          metalness: 0.8,
          roughness: 0.3,
          emissive: lit ? 0x7ad8ff : 0x000000,
          emissiveIntensity: lit ? 0.65 : 0,
        }),
      )
      const r = major - tube * 0.15
      plate.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
      plate.lookAt(0, 0, 0)
      plate.rotateX(Math.PI / 2)
      this.plates.push(plate)
      g.add(plate)
    }

    const glow = new THREE.Mesh(
      new THREE.TorusGeometry(major, 0.06, 8, 200),
      new THREE.MeshBasicMaterial({
        color: 0x7ec8ff,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    g.add(glow)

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
