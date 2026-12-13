import * as THREE from 'three'
import { dressStandard, type RingfallAssets, type TextureSet } from '../rendering/AssetLibrary'

/**
 * Slot C — dramatic silhouette title backdrop:
 * one Installation-04-style ring backlit by a star / Threshold limb,
 * high-contrast CE cinematic look, deep black space.
 * Framing keeps a single readable ring oval (never edge-on “pipes”).
 */
export class HaloCEMenuWorld {
  readonly root = new THREE.Group()
  private readonly ringPivot = new THREE.Group()
  private readonly stars: THREE.Points
  private readonly planet: THREE.Mesh
  private readonly backlight: THREE.PointLight
  private readonly corona: THREE.Mesh
  private torusMesh: THREE.Mesh | null = null
  private outerShell: THREE.Mesh | null = null
  private innerBand: THREE.Mesh | null = null
  private readonly plates: THREE.Mesh[] = []
  private readonly rimLight: THREE.DirectionalLight
  private readonly fill: THREE.AmbientLight
  private readonly hemi: THREE.HemisphereLight
  private elapsed = 0
  private prevFog: THREE.Fog | THREE.FogExp2 | null = null
  private prevBackground: THREE.Color | THREE.Texture | null = null
  private active = false

  constructor(private scene: THREE.Scene) {
    this.root.name = 'HaloCEMenuWorld'
    this.root.visible = false

    this.fill = new THREE.AmbientLight(0x05070c, 0.1)
    this.root.add(this.fill)
    this.hemi = new THREE.HemisphereLight(0x0c1420, 0x000000, 0.16)
    this.root.add(this.hemi)

    // Star behind the ring aperture — primary silhouette backlight
    this.backlight = new THREE.PointLight(0xffe2b8, 5.5, 140, 1.45)
    this.backlight.position.set(14, 10, -42)
    this.root.add(this.backlight)

    this.rimLight = new THREE.DirectionalLight(0xd0e8ff, 2.1)
    this.rimLight.position.set(36, 22, -48)
    this.root.add(this.rimLight)

    const warmLimb = new THREE.DirectionalLight(0xff9a50, 0.55)
    warmLimb.position.set(-30, -12, -10)
    this.root.add(warmLimb)

    this.stars = this.buildStars()
    this.root.add(this.stars)

    // Threshold: large gas giant, lower-left / behind — not Saturn-style “inside” the ring
    this.planet = this.buildPlanet()
    this.planet.position.set(-22, -14, -55)
    this.planet.scale.setScalar(1.0)
    this.root.add(this.planet)

    this.corona = this.buildCorona()
    this.corona.position.copy(this.backlight.position)
    this.root.add(this.corona)

    // Single ring — oblique oval silhouette, right of menu chrome
    this.ringPivot.add(this.buildRing())
    this.ringPivot.position.set(7.5, 0.2, -10)
    this.ringPivot.rotation.x = 0.85
    this.ringPivot.rotation.z = -0.55
    this.ringPivot.rotation.y = 0.05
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
    this.scene.background = new THREE.Color(0x000104)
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

  /** Orbit that preserves a clean single-ring silhouette and a quiet left third. */
  updateCamera(camera: THREE.PerspectiveCamera, dt: number): void {
    this.elapsed += dt
    this.ringPivot.rotation.y += dt * 0.048
    this.planet.rotation.y += dt * 0.015
    this.stars.rotation.y += dt * 0.0018
    // Billboards stay facing the camera-ish; gentle spin is fine for the sprite corona
    this.corona.lookAt(camera.position)

    const t = this.elapsed * 0.11
    // Narrow yaw so the ring never goes edge-on (crossed-pipe look)
    const yaw = -0.22 + Math.sin(t) * 0.2
    const bob = Math.sin(t * 0.5) * 0.9
    const focus = this.ringPivot.position
    camera.position.set(
      focus.x + Math.sin(yaw) * 14 - 5.5,
      focus.y + 4.5 + bob,
      focus.z + Math.cos(yaw) * 16 + 8,
    )
    camera.lookAt(focus.x + 1.5, focus.y + 0.2, focus.z - 2)
    const nextFov = THREE.MathUtils.damp(camera.fov, 40, 4, dt)
    if (Math.abs(camera.fov - nextFov) > 0.05) {
      camera.fov = nextFov
      camera.updateProjectionMatrix()
    }
  }

  /** Dress ring metal / inner band; keep Threshold as procedural gas giant. */
  dress(assets: RingfallAssets): void {
    if (this.torusMesh) {
      const mat = this.torusMesh.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.concrete, 3, 36), {
        color: 0xffffff,
        metalness: 0.82,
        roughness: 0.36,
        envMapIntensity: 0.45,
        emissiveIntensity: 0.015,
        normalScale: 0.5,
      })
      mat.color.setHex(0x1a1e24)
    }
    if (this.outerShell) {
      const mat = this.outerShell.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.concrete, 2, 40), {
        color: 0xffffff,
        metalness: 0.88,
        roughness: 0.3,
        envMapIntensity: 0.35,
        emissiveIntensity: 0.01,
        normalScale: 0.4,
      })
      mat.color.setHex(0x0c0e12)
    }
    if (this.innerBand) {
      const mat = this.innerBand.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.grass, 2, 28), {
        color: 0xffffff,
        metalness: 0.04,
        roughness: 0.9,
        envMapIntensity: 0.2,
        emissiveIntensity: 0.18,
        normalScale: 0.65,
      })
    }
    for (const plate of this.plates) {
      const mat = plate.material as THREE.MeshStandardMaterial
      const lit = mat.emissiveIntensity > 0.1
      dressStandard(mat, lit ? assets.forerunner : assets.concrete, {
        color: 0xffffff,
        metalness: lit ? 0.84 : 0.68,
        roughness: lit ? 0.26 : 0.42,
        envMapIntensity: 0.55,
        emissiveIntensity: lit ? 0.5 : 0.01,
        normalScale: 0.5,
      })
      if (!lit) mat.color.setHex(0x14181e)
    }
    // Threshold stays procedural — grass dress made it read as Earth/Saturn.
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
    const count = 3600
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const r = 100 + Math.random() * 260
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
      positions[i * 3 + 2] = r * Math.cos(phi)
      const bright = Math.random() > 0.94
      const c = bright ? 1 : 0.18 + Math.random() * 0.3
      colors[i * 3] = c
      colors[i * 3 + 1] = c * (0.9 + Math.random() * 0.1)
      colors[i * 3 + 2] = bright ? 1 : Math.min(1, c * 1.1)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.26,
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    )
  }

  private buildPlanet(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(18, 64, 40)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const ctx = canvas.getContext('2d')!
    const grd = ctx.createLinearGradient(0, 0, 0, 512)
    grd.addColorStop(0, '#0a0604')
    grd.addColorStop(0.2, '#3a2010')
    grd.addColorStop(0.38, '#8a4a22')
    grd.addColorStop(0.5, '#c87840')
    grd.addColorStop(0.62, '#6a3818')
    grd.addColorStop(0.8, '#2a1408')
    grd.addColorStop(1, '#040200')
    ctx.fillStyle = grd
    ctx.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 55; i++) {
      const y = Math.random() * 512
      ctx.fillStyle = `rgba(${160 + Math.random() * 80},${70 + Math.random() * 50},${20},${0.05 + Math.random() * 0.12})`
      ctx.fillRect(0, y, 512, 3 + Math.random() * 16)
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshStandardMaterial({
      map,
      roughness: 0.95,
      metalness: 0.02,
      emissive: 0x502418,
      emissiveIntensity: 0.32,
      emissiveMap: map,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(18.7, 32, 24),
        new THREE.MeshBasicMaterial({
          color: 0xffa060,
          transparent: true,
          opacity: 0.16,
          side: THREE.BackSide,
          depthWrite: false,
        }),
      ),
    )
    return mesh
  }

  private buildCorona(): THREE.Mesh {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')!
    const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 128)
    g.addColorStop(0, 'rgba(255,250,235,1)')
    g.addColorStop(0.12, 'rgba(255,220,160,0.9)')
    g.addColorStop(0.35, 'rgba(255,150,70,0.4)')
    g.addColorStop(0.65, 'rgba(140,60,20,0.1)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 256, 256)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    )
    mesh.renderOrder = -1
    return mesh
  }

  private buildRing(): THREE.Group {
    const g = new THREE.Group()
    const R = 10.5

    const outer = new THREE.Mesh(
      new THREE.TorusGeometry(R, 0.78, 22, 180),
      new THREE.MeshStandardMaterial({
        color: 0x0a0c10,
        metalness: 0.88,
        roughness: 0.38,
        emissive: 0x020304,
        emissiveIntensity: 0.06,
      }),
    )
    this.outerShell = outer
    g.add(outer)

    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(R, 0.5, 18, 180),
      new THREE.MeshStandardMaterial({
        color: 0x1c222a,
        metalness: 0.75,
        roughness: 0.4,
        emissive: 0x060a10,
        emissiveIntensity: 0.1,
      }),
    )
    this.torusMesh = torus
    g.add(torus)

    // Inner habitat band — subtle glow when rim-lit
    const inner = new THREE.Mesh(
      new THREE.TorusGeometry(R, 0.28, 14, 180),
      new THREE.MeshStandardMaterial({
        color: 0x163428,
        metalness: 0.06,
        roughness: 0.9,
        emissive: 0x1a4030,
        emissiveIntensity: 0.4,
      }),
    )
    inner.scale.set(1, 1, 1.012)
    this.innerBand = inner
    g.add(inner)

    g.add(
      new THREE.Mesh(
        new THREE.TorusGeometry(R, 0.055, 8, 180),
        new THREE.MeshBasicMaterial({
          color: 0xffd0a0,
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    )
    g.add(
      new THREE.Mesh(
        new THREE.TorusGeometry(R * 0.997, 0.03, 8, 180),
        new THREE.MeshBasicMaterial({
          color: 0x8ad0ff,
          transparent: true,
          opacity: 0.25,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    )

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
