import * as THREE from 'three'
import { dressStandard, type RingfallAssets, type TextureSet } from '../rendering/AssetLibrary'

/**
 * Halo: Combat Evolved–inspired title backdrop:
 * starfield, planet, and a slowly orbiting ringworld framed for a left-side menu.
 */
export class HaloCEMenuWorld {
  readonly root = new THREE.Group()
  private readonly ringPivot = new THREE.Group()
  private readonly stars: THREE.Points
  private readonly planet: THREE.Mesh
  private torusMesh: THREE.Mesh | null = null
  private innerBand: THREE.Mesh | null = null
  private readonly plates: THREE.Mesh[] = []
  private readonly rimLight: THREE.DirectionalLight
  private readonly fill: THREE.AmbientLight
  private readonly hemi: THREE.HemisphereLight
  private readonly keyLight: THREE.DirectionalLight
  private readonly sunGlow: THREE.Mesh
  private elapsed = 0
  private prevFog: THREE.Fog | THREE.FogExp2 | null = null
  private prevBackground: THREE.Color | THREE.Texture | null = null
  private active = false

  constructor(private scene: THREE.Scene) {
    this.root.name = 'HaloCEMenuWorld'
    this.root.visible = false

    // Deep space — cooler fill, warm key for CE hero contrast
    this.fill = new THREE.AmbientLight(0x121820, 0.28)
    this.root.add(this.fill)
    this.hemi = new THREE.HemisphereLight(0x3a5578, 0x040508, 0.48)
    this.root.add(this.hemi)
    this.rimLight = new THREE.DirectionalLight(0xb8d4ff, 1.65)
    this.rimLight.position.set(-48, 26, 36)
    this.root.add(this.rimLight)
    this.keyLight = new THREE.DirectionalLight(0xffe2b8, 0.72)
    this.keyLight.position.set(38, 14, -28)
    this.root.add(this.keyLight)

    this.stars = this.buildStars()
    this.root.add(this.stars)

    this.planet = this.buildPlanet()
    // Bias planet left/back so the ring reads as the right-side hero
    this.planet.position.set(-22, -5, -48)
    this.root.add(this.planet)

    this.sunGlow = this.buildSunGlow()
    this.sunGlow.position.set(42, 18, -55)
    this.root.add(this.sunGlow)

    this.ringPivot.add(this.buildRing())
    // Sit the ring in the clear right half of a left-menu composition
    this.ringPivot.position.set(9, -1.2, -6)
    this.ringPivot.rotation.x = 0.62
    this.ringPivot.rotation.z = -0.32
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
    this.scene.background = new THREE.Color(0x010308)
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

  /** Slow heroic drift — camera holds the ring as a right-side silhouette. */
  updateCamera(camera: THREE.PerspectiveCamera, dt: number): void {
    this.elapsed += dt
    this.ringPivot.rotation.y += dt * 0.055
    this.planet.rotation.y += dt * 0.016
    this.stars.rotation.y += dt * 0.0022

    const t = this.elapsed * 0.11
    const look = this.ringPivot.position
    camera.position.set(
      2.2 + Math.cos(t) * 1.6,
      3.4 + Math.sin(t * 0.55) * 0.55,
      16.5 + Math.sin(t * 0.35) * 1.1,
    )
    camera.lookAt(look.x - 1.5, look.y + 0.8, look.z)
    const nextFov = THREE.MathUtils.damp(camera.fov, 42, 3.5, dt)
    if (Math.abs(camera.fov - nextFov) > 0.04) {
      camera.fov = nextFov
      camera.updateProjectionMatrix()
    }
  }

  /** Swap the flat title meshes for tiled CC0 metal and ground. */
  dress(assets: RingfallAssets): void {
    if (this.torusMesh) {
      const mat = this.torusMesh.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.concrete, 3, 36), {
        color: 0xffffff,
        metalness: 0.68,
        roughness: 0.38,
        envMapIntensity: 1.25,
        emissiveIntensity: 0.05,
        normalScale: 0.7,
      })
    }
    if (this.innerBand) {
      const mat = this.innerBand.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.grass, 2, 28), {
        color: 0xffffff,
        metalness: 0.04,
        roughness: 0.88,
        envMapIntensity: 0.4,
        emissiveIntensity: 0.07,
        normalScale: 0.8,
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
        emissiveIntensity: lit ? 0.45 : 0.02,
        normalScale: 0.65,
      })
    }
    const planetMat = this.planet.material as THREE.MeshStandardMaterial
    dressStandard(planetMat, tiled(assets.grass, 4, 2), {
      color: 0xffffff,
      metalness: 0.02,
      roughness: 0.92,
      envMapIntensity: 0.35,
      emissiveIntensity: 0.08,
      normalScale: 0.75,
    })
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
    const count = 3200
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const r = 90 + Math.random() * 240
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
      positions[i * 3 + 2] = r * Math.cos(phi)
      const warm = Math.random() > 0.88
      const c = 0.65 + Math.random() * 0.35
      colors[i * 3] = warm ? c : c * 0.85
      colors[i * 3 + 1] = warm ? c * 0.88 : c * 0.92
      colors[i * 3 + 2] = warm ? c * 0.7 : 1
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const mat = new THREE.PointsMaterial({
      size: 0.32,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      sizeAttenuation: true,
    })
    return new THREE.Points(geo, mat)
  }

  private buildSunGlow(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(2.4, 24, 16)
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd6a0,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const core = new THREE.Mesh(geo, mat)
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 24, 16),
      new THREE.MeshBasicMaterial({
        color: 0xffb070,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    core.add(halo)
    return core
  }

  private buildPlanet(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(11, 48, 32)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')!
    const grd = ctx.createLinearGradient(0, 0, 0, 256)
    grd.addColorStop(0, '#1a4060')
    grd.addColorStop(0.4, '#2a6a4a')
    grd.addColorStop(0.7, '#3a5080')
    grd.addColorStop(1, '#0a1828')
    ctx.fillStyle = grd
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.08})`
      ctx.beginPath()
      ctx.ellipse(Math.random() * 256, Math.random() * 256, 20 + Math.random() * 40, 8 + Math.random() * 16, Math.random(), 0, Math.PI * 2)
      ctx.fill()
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshStandardMaterial({
      map,
      roughness: 0.85,
      metalness: 0.05,
      emissive: 0x102030,
      emissiveIntensity: 0.15,
    })
    const mesh = new THREE.Mesh(geo, mat)
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(11.4, 32, 24),
      new THREE.MeshBasicMaterial({
        color: 0x6ab0ff,
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    )
    mesh.add(atmo)
    return mesh
  }

  private buildRing(): THREE.Group {
    const g = new THREE.Group()
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(9.4, 0.58, 18, 160),
      new THREE.MeshStandardMaterial({
        color: 0x6a7a88,
        metalness: 0.58,
        roughness: 0.42,
        emissive: 0x1a3040,
        emissiveIntensity: 0.22,
      }),
    )
    torus.castShadow = false
    this.torusMesh = torus
    g.add(torus)

    const inner = new THREE.Mesh(
      new THREE.TorusGeometry(9.4, 0.3, 12, 160),
      new THREE.MeshStandardMaterial({
        color: 0x3a6a48,
        metalness: 0.1,
        roughness: 0.8,
        emissive: 0x1a4028,
        emissiveIntensity: 0.28,
      }),
    )
    inner.scale.set(1, 1, 1.02)
    this.innerBand = inner
    g.add(inner)

    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(1.35, 0.12, 0.78),
        new THREE.MeshStandardMaterial({
          color: i % 3 === 0 ? 0x8a9aaa : 0x4a5560,
          metalness: 0.72,
          roughness: 0.32,
          emissive: i % 5 === 0 ? 0x3de8ff : 0x000000,
          emissiveIntensity: i % 5 === 0 ? 0.4 : 0,
        }),
      )
      plate.position.set(Math.cos(a) * 9.4, 0, Math.sin(a) * 9.4)
      plate.lookAt(0, 0, 0)
      plate.rotateX(Math.PI / 2)
      this.plates.push(plate)
      g.add(plate)
    }

    const glow = new THREE.Mesh(
      new THREE.TorusGeometry(9.4, 0.09, 8, 160),
      new THREE.MeshBasicMaterial({
        color: 0x8ed0ff,
        transparent: true,
        opacity: 0.4,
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
