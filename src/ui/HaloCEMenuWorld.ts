import * as THREE from 'three'
import { dressStandard, type RingfallAssets, type TextureSet } from '../rendering/AssetLibrary'

/**
 * Halo: Combat Evolved–inspired title backdrop — SWARM SLOT B.
 * Closer fly-along of ONE ring segment: camera skims near the structure so
 * the exterior shell and interior landscape band both read clearly, with
 * Threshold still in frame. Single coherent Installation-04-style ring only
 * (never two perpendicular pieces). Original procedural + Poly Haven CC0.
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

  /** Major radius — large enough that the far arc falls out of a close skim. */
  private readonly major = 24

  constructor(private scene: THREE.Scene) {
    this.root.name = 'HaloCEMenuWorld'
    this.root.visible = false

    this.fill = new THREE.AmbientLight(0x081018, 0.22)
    this.root.add(this.fill)
    this.hemi = new THREE.HemisphereLight(0x1a3858, 0x020408, 0.34)
    this.root.add(this.hemi)
    this.keyLight = new THREE.DirectionalLight(0xb8ecff, 1.5)
    this.keyLight.position.set(40, 32, -12)
    this.root.add(this.keyLight)
    this.rimLight = new THREE.DirectionalLight(0xffe4c0, 0.42)
    this.rimLight.position.set(-30, 12, 24)
    this.root.add(this.rimLight)
    this.planetFill = new THREE.DirectionalLight(0xd49858, 0.65)
    this.planetFill.position.set(-24, -18, 6)
    this.root.add(this.planetFill)

    this.stars = this.buildStars()
    this.root.add(this.stars)

    this.nebula = this.buildNebula()
    this.nebula.position.set(34, 22, -70)
    this.nebula.scale.setScalar(1.25)
    this.root.add(this.nebula)

    // Threshold — kept behind the skim so it peeks under the near arc
    this.planet = this.buildGasGiant()
    this.planet.position.set(-28, -22, -55)
    this.planet.scale.setScalar(1.45)
    this.root.add(this.planet)

    this.ringPivot.add(this.buildRing())
    // Orient so a single arc fills the CE skim frame (not a distant thin line)
    this.ringPivot.position.set(0, -1, -8)
    this.ringPivot.rotation.x = 0.95
    this.ringPivot.rotation.y = -0.35
    this.ringPivot.rotation.z = 0.4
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
   * Close fly-along: camera is expressed in ring-local space so it stays
   * glued to one segment — exterior shell + interior landscape both read.
   */
  updateCamera(camera: THREE.PerspectiveCamera, dt: number): void {
    this.elapsed += dt
    // Slow yaw only — never tumble into a crossed / figure-8 silhouette
    this.ringPivot.rotation.y += dt * 0.022
    this.planet.rotation.y += dt * 0.007
    this.stars.rotation.y += dt * 0.0012
    this.nebula.rotation.z += dt * 0.005

    const t = this.elapsed * 0.065
    const R = this.major
    // Travel along one segment; keep far arc out of frame
    const travel = -0.25 + Math.sin(t * 0.45) * 0.12
    const camR = R + 1.35
    const camY = 0.95 + Math.sin(t * 0.7) * 0.2

    this.ringPivot.updateWorldMatrix(true, false)

    const worldPos = new THREE.Vector3(Math.cos(travel) * camR, camY, Math.sin(travel) * camR)
    this.ringPivot.localToWorld(worldPos)

    // Look ahead along the arc, slightly inward so the green band is visible
    const lookWorld = new THREE.Vector3(
      Math.cos(travel + 0.55) * (R - 0.2),
      0.05,
      Math.sin(travel + 0.55) * (R - 0.2),
    )
    this.ringPivot.localToWorld(lookWorld)

    camera.position.copy(worldPos)
    camera.lookAt(lookWorld)

    const nextFov = THREE.MathUtils.damp(camera.fov, 52, 3.2, dt)
    if (Math.abs(camera.fov - nextFov) > 0.04) {
      camera.fov = nextFov
      camera.updateProjectionMatrix()
    }
  }

  /** Apply Poly Haven CC0 surfaces once the library finishes streaming. */
  dress(assets: RingfallAssets): void {
    if (this.torusMesh) {
      const mat = this.torusMesh.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.concrete, 6, 64), {
        color: 0xffffff,
        metalness: 0.76,
        roughness: 0.32,
        envMapIntensity: 1.3,
        emissiveIntensity: 0.04,
        normalScale: 0.72,
      })
    }
    if (this.innerBand) {
      const mat = this.innerBand.material as THREE.MeshStandardMaterial
      // Keep procedural ocean/land map; only borrow grass normals for relief
      const grass = tiled(assets.grass, 5, 48)
      mat.normalMap = grass.normal
      mat.roughnessMap = grass.rough
      mat.color.setHex(0xffffff)
      mat.metalness = 0.03
      mat.roughness = 0.9
      mat.envMapIntensity = 0.55
      mat.emissiveIntensity = 0.14
      mat.needsUpdate = true
    }
    for (const plate of this.plates) {
      const mat = plate.material as THREE.MeshStandardMaterial
      const lit = mat.emissiveIntensity > 0.1
      dressStandard(mat, lit ? assets.forerunner : assets.concrete, {
        color: 0xffffff,
        metalness: lit ? 0.86 : 0.6,
        roughness: lit ? 0.24 : 0.42,
        envMapIntensity: 1.15,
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
    const count = 4000
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const r = 100 + Math.random() * 280
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
      positions[i * 3 + 2] = r * Math.cos(phi)
      const teal = Math.random() > 0.85
      const c = 0.62 + Math.random() * 0.38
      colors[i * 3] = teal ? c * 0.68 : c
      colors[i * 3 + 1] = teal ? c * 0.96 : c * 0.9
      colors[i * 3 + 2] = 1
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.36,
        vertexColors: true,
        transparent: true,
        opacity: 0.93,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    )
  }

  private buildNebula(): THREE.Mesh {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')!
    const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 128)
    g.addColorStop(0, 'rgba(230, 252, 255, 0.95)')
    g.addColorStop(0.22, 'rgba(110, 220, 245, 0.5)')
    g.addColorStop(0.5, 'rgba(35, 110, 175, 0.2)')
    g.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 28; i++) {
      const x = 70 + Math.random() * 110
      const y = 70 + Math.random() * 110
      const rg = ctx.createRadialGradient(x, y, 0, x, y, 10 + Math.random() * 22)
      rg.addColorStop(0, `rgba(160, 235, 255, ${0.12 + Math.random() * 0.22})`)
      rg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = rg
      ctx.fillRect(0, 0, 256, 256)
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(68, 68), mat)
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
      ['#c87038', 0.22],
      ['#7a3818', 0.34],
      ['#d89048', 0.45],
      ['#a85828', 0.58],
      ['#e8b070', 0.68],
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
    for (let i = 0; i < 55; i++) {
      ctx.fillStyle = `rgba(255, 205, 150, ${0.03 + Math.random() * 0.07})`
      ctx.beginPath()
      ctx.ellipse(
        Math.random() * 512,
        Math.random() * 256,
        28 + Math.random() * 70,
        3 + Math.random() * 8,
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
      roughness: 0.95,
      metalness: 0,
      emissive: 0x3a1608,
      emissiveIntensity: 0.22,
    })
    const mesh = new THREE.Mesh(geo, mat)
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(32.9, 32, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffb070,
        transparent: true,
        opacity: 0.13,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    )
    mesh.add(atmo)
    return mesh
  }

  /**
   * Single Installation-04 ring. Exterior shell + interior landscape ribbon +
   * short retaining walls. No floating plates that read as a second orbit.
   */
  private buildRing(): THREE.Group {
    const g = new THREE.Group()
    const major = this.major
    const tube = 0.85

    // Exterior shell — continuous dark metal
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(major, tube, 32, 320),
      new THREE.MeshStandardMaterial({
        color: 0x4a5564,
        metalness: 0.76,
        roughness: 0.34,
        emissive: 0x0a1016,
        emissiveIntensity: 0.12,
      }),
    )
    this.torusMesh = torus
    g.add(torus)

    // Interior landscape band — continuous terrain facing the ring center
    const inner = new THREE.Mesh(
      new THREE.TorusGeometry(major, tube * 0.78, 24, 320),
      new THREE.MeshStandardMaterial({
        map: this.buildInteriorMap(),
        color: 0xffffff,
        metalness: 0.04,
        roughness: 0.88,
        emissive: 0x143020,
        emissiveIntensity: 0.3,
      }),
    )
    inner.scale.set(0.985, 0.985, 0.985)
    this.innerBand = inner
    g.add(inner)

    // Retaining walls (atmosphere lips) — short, flush to the tube
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x353e48,
      metalness: 0.72,
      roughness: 0.38,
      emissive: 0x060a10,
      emissiveIntensity: 0.06,
    })
    for (const y of [-0.55, 0.55]) {
      const wall = new THREE.Mesh(new THREE.TorusGeometry(major, 0.08, 8, 240), wallMat.clone())
      wall.position.y = y
      g.add(wall)
    }

    // Flush panel lights only on the near skim arc — avoid a far-side dashed “second ring”
    for (let i = 0; i < 18; i++) {
      const a = -0.9 + (i / 17) * 1.8
      const lit = i % 4 === 0
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.035, 0.26),
        new THREE.MeshStandardMaterial({
          color: 0x3a4550,
          metalness: 0.84,
          roughness: 0.28,
          emissive: lit ? 0x7ad8ff : 0x000000,
          emissiveIntensity: lit ? 0.45 : 0,
        }),
      )
      const r = major + tube * 0.12
      plate.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
      plate.lookAt(0, 0, 0)
      plate.rotateX(Math.PI / 2)
      this.plates.push(plate)
      g.add(plate)
    }

    const glow = new THREE.Mesh(
      new THREE.TorusGeometry(major - tube * 0.4, 0.045, 8, 240),
      new THREE.MeshBasicMaterial({
        color: 0x7ec8ff,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    g.add(glow)

    return g
  }

  /** Procedural interior band: oceans / land / cloud wisps (original art). */
  private buildInteriorMap(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 128
    const ctx = canvas.getContext('2d')!
    const ocean = ctx.createLinearGradient(0, 0, 0, 128)
    ocean.addColorStop(0, '#1a4a6a')
    ocean.addColorStop(0.45, '#2a6a58')
    ocean.addColorStop(1, '#1a3850')
    ctx.fillStyle = ocean
    ctx.fillRect(0, 0, 1024, 128)
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = `rgba(40, 110, 55, ${0.35 + Math.random() * 0.45})`
      ctx.beginPath()
      ctx.ellipse(
        Math.random() * 1024,
        20 + Math.random() * 90,
        40 + Math.random() * 90,
        8 + Math.random() * 22,
        Math.random() * 0.4,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(230, 240, 255, ${0.08 + Math.random() * 0.18})`
      ctx.beginPath()
      ctx.ellipse(
        Math.random() * 1024,
        Math.random() * 128,
        30 + Math.random() * 60,
        4 + Math.random() * 10,
        0,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.wrapS = THREE.RepeatWrapping
    map.wrapT = THREE.RepeatWrapping
    map.repeat.set(10, 1)
    return map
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
