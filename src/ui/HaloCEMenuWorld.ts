import * as THREE from 'three'
import { dressStandard, type RingfallAssets, type TextureSet } from '../rendering/AssetLibrary'

/**
 * Title backdrop — CE menu orbital angle with wedding-ring geometry:
 * one Installation-04 ring (flat metal exterior + green interior band),
 * camera near the outer hull so the arc sweeps bottom-left → top/right
 * (CE MobyGames / Halopedia), Threshold lower-left, star key upper-right.
 */
export class HaloCEMenuWorld {
  readonly root = new THREE.Group()
  private readonly ringPivot = new THREE.Group()
  private readonly stars: THREE.Points
  private readonly planet: THREE.Mesh
  private readonly backlight: THREE.PointLight
  private readonly corona: THREE.Mesh
  private outerShell: THREE.Mesh | null = null
  private innerBand: THREE.Mesh | null = null
  private readonly metalFaces: THREE.Mesh[] = []
  private readonly rimLight: THREE.DirectionalLight
  private readonly fill: THREE.AmbientLight
  private readonly hemi: THREE.HemisphereLight
  private elapsed = 0
  private prevFog: THREE.Fog | THREE.FogExp2 | null = null
  private prevBackground: THREE.Color | THREE.Texture | null = null
  private active = false
  /** Major radius — large vs band thickness so CE scale reads (wedding profile unchanged). */
  private readonly major = 18

  constructor(private scene: THREE.Scene) {
    this.root.name = 'HaloCEMenuWorld'
    this.root.visible = false

    this.fill = new THREE.AmbientLight(0x05070c, 0.1)
    this.root.add(this.fill)
    this.hemi = new THREE.HemisphereLight(0x0c1420, 0x000000, 0.16)
    this.root.add(this.hemi)

    // Teal/warm key from upper-right (CE nebula side)
    this.backlight = new THREE.PointLight(0xffe2b8, 4.2, 160, 1.35)
    this.backlight.position.set(48, 34, -70)
    this.root.add(this.backlight)

    this.rimLight = new THREE.DirectionalLight(0xa8e8ff, 1.6)
    this.rimLight.position.set(55, 40, -25)
    this.root.add(this.rimLight)

    const warmLimb = new THREE.DirectionalLight(0xff9a50, 0.65)
    warmLimb.position.set(-40, -20, 10)
    this.root.add(warmLimb)

    const habitatFill = new THREE.DirectionalLight(0x6aad78, 0.38)
    habitatFill.position.set(8, 10, 16)
    this.root.add(habitatFill)

    this.stars = this.buildStars()
    this.root.add(this.stars)

    // Threshold — large lower-left limb, kept in frame beside the near hull
    this.planet = this.buildPlanet()
    this.planet.position.set(-28, -26, -38)
    this.planet.scale.setScalar(1.35)
    this.root.add(this.planet)

    this.corona = this.buildCorona()
    this.corona.position.set(42, 32, -85)
    this.corona.scale.setScalar(1.35)
    this.backlight.position.copy(this.corona.position)
    this.root.add(this.corona)

    // CE composition tilt: near hull bottom-left → arc sweeps up/away to the right
    this.ringPivot.add(this.buildRing())
    this.ringPivot.position.set(3, -2.5, -11)
    this.ringPivot.rotation.x = 1.08
    this.ringPivot.rotation.y = 0.48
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

  /**
   * CE menu orbital fly-around (world-space): close enough that the ring reads as
   * a huge curve — outer shell + interior band + Threshold — not a distant hoop.
   */
  updateCamera(camera: THREE.PerspectiveCamera, dt: number): void {
    this.elapsed += dt
    this.ringPivot.rotation.y += dt * 0.03
    this.planet.rotation.y += dt * 0.01
    this.stars.rotation.y += dt * 0.0018
    this.corona.lookAt(camera.position)

    const t = this.elapsed * 0.09
    // Close fly-around: ring as a massive CE curve (narrow path, never edge-on pipes)
    camera.position.set(
      -1.5 + Math.cos(t) * 2.2,
      5.2 + Math.sin(t * 0.55) * 1.0,
      13 + Math.sin(t * 0.4) * 1.4,
    )
    const look = this.ringPivot.position
    // Bias look along the CE sweep: near hull BL → aperture / far arc UR
    camera.lookAt(look.x + 4, look.y + 1.6, look.z - 6)
    const targetFov = 48
    const nextFov =
      this.elapsed < 0.25 ? targetFov : THREE.MathUtils.damp(camera.fov, targetFov, 3.5, dt)
    if (Math.abs(camera.fov - nextFov) > 0.02) {
      camera.fov = nextFov
      camera.updateProjectionMatrix()
    }
  }

  /** Dress outer metal / inner terrain; keep Threshold procedural. */
  dress(assets: RingfallAssets): void {
    if (this.outerShell) {
      const mat = this.outerShell.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.concrete, 4, 48), {
        color: 0xffffff,
        metalness: 0.9,
        roughness: 0.28,
        envMapIntensity: 0.4,
        emissiveIntensity: 0.01,
        normalScale: 0.45,
      })
      mat.color.setHex(0x0e1218)
    }
    for (const face of this.metalFaces) {
      const mat = face.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.concrete, 3, 36), {
        color: 0xffffff,
        metalness: 0.86,
        roughness: 0.32,
        envMapIntensity: 0.38,
        emissiveIntensity: 0.012,
        normalScale: 0.4,
      })
      mat.color.setHex(0x12161c)
    }
    if (this.innerBand) {
      const mat = this.innerBand.material as THREE.MeshStandardMaterial
      // Keep procedural land/ocean map; borrow grass normals for relief
      const grass = tiled(assets.grass, 3, 32)
      mat.normalMap = grass.normal
      mat.roughnessMap = grass.rough
      mat.metalness = 0.03
      mat.roughness = 0.9
      mat.envMapIntensity = 0.22
      mat.emissiveIntensity = 0.22
      mat.needsUpdate = true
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

  /**
   * Wedding-ring Installation 04: rectangular cross-section (not a tube).
   * Flat outer face = metal; flat inner face = green terrain band;
   * flat top/bottom annular rims = metal. Torus default plane (XY).
   */
  private buildRing(): THREE.Group {
    const g = new THREE.Group()
    const major = this.major
    // Thin rectangular cross-section (wedding band) — flat faces, not a round tube
    const bandWidth = 0.52
    const wallHeight = 2.1
    const segments = 220
    const innerR = major - bandWidth / 2
    const outerR = major + bandWidth / 2

    const metalMat = () =>
      new THREE.MeshStandardMaterial({
        color: 0x0c1016,
        metalness: 0.9,
        roughness: 0.32,
        emissive: 0x020304,
        emissiveIntensity: 0.06,
      })

    // Outer cylindrical face (metallic) — cylinder along Z to match Torus XY plane
    const outer = new THREE.Mesh(
      new THREE.CylinderGeometry(outerR, outerR, wallHeight, segments, 1, true),
      metalMat(),
    )
    outer.rotation.x = Math.PI / 2
    this.outerShell = outer
    g.add(outer)

    // Inner walkable face (terrain) — BackSide so exterior viewers see the habitat
    const inner = new THREE.Mesh(
      new THREE.CylinderGeometry(innerR, innerR, wallHeight * 0.94, segments, 1, true),
      new THREE.MeshStandardMaterial({
        map: this.buildInteriorMap(),
        color: 0xffffff,
        metalness: 0.04,
        roughness: 0.9,
        emissive: 0x1a4030,
        emissiveIntensity: 0.38,
        side: THREE.BackSide,
      }),
    )
    inner.rotation.x = Math.PI / 2
    this.innerBand = inner
    g.add(inner)

    // Flat annular rims (top / bottom of the band)
    const rimGeo = new THREE.RingGeometry(innerR, outerR, segments)
    const rimA = new THREE.Mesh(rimGeo, metalMat())
    rimA.position.z = wallHeight / 2
    this.metalFaces.push(rimA)
    g.add(rimA)

    const rimB = new THREE.Mesh(rimGeo.clone(), metalMat())
    rimB.position.z = -wallHeight / 2
    rimB.rotation.y = Math.PI
    this.metalFaces.push(rimB)
    g.add(rimB)

    // Thin edge highlights — rectangular lip glints, not fat glow tubes
    const warmEdge = new THREE.Mesh(
      new THREE.CylinderGeometry(outerR + 0.01, outerR + 0.01, 0.04, segments, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd0a0,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    warmEdge.rotation.x = Math.PI / 2
    g.add(warmEdge)

    const coolEdge = new THREE.Mesh(
      new THREE.CylinderGeometry(innerR - 0.01, innerR - 0.01, 0.03, segments, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x8ad0ff,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    coolEdge.rotation.x = Math.PI / 2
    g.add(coolEdge)

    return g
  }

  /** Procedural interior band: forests / land / cloud wisps (original art). */
  private buildInteriorMap(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 128
    const ctx = canvas.getContext('2d')!
    const base = ctx.createLinearGradient(0, 0, 0, 128)
    base.addColorStop(0, '#1a4a38')
    base.addColorStop(0.35, '#2a6a48')
    base.addColorStop(0.65, '#1e5838')
    base.addColorStop(1, '#143828')
    ctx.fillStyle = base
    ctx.fillRect(0, 0, 1024, 128)
    for (let i = 0; i < 48; i++) {
      ctx.fillStyle = `rgba(${30 + Math.random() * 40}, ${90 + Math.random() * 70}, ${40 + Math.random() * 30}, ${0.35 + Math.random() * 0.45})`
      ctx.beginPath()
      ctx.ellipse(
        Math.random() * 1024,
        16 + Math.random() * 96,
        36 + Math.random() * 80,
        8 + Math.random() * 20,
        Math.random() * 0.5,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }
    for (let i = 0; i < 28; i++) {
      ctx.fillStyle = `rgba(40, 90, 130, ${0.2 + Math.random() * 0.3})`
      ctx.beginPath()
      ctx.ellipse(
        Math.random() * 1024,
        30 + Math.random() * 70,
        50 + Math.random() * 70,
        6 + Math.random() * 14,
        0,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }
    for (let i = 0; i < 50; i++) {
      ctx.fillStyle = `rgba(230, 240, 255, ${0.06 + Math.random() * 0.16})`
      ctx.beginPath()
      ctx.ellipse(
        Math.random() * 1024,
        Math.random() * 128,
        28 + Math.random() * 55,
        4 + Math.random() * 9,
        0,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.wrapS = THREE.RepeatWrapping
    map.wrapT = THREE.ClampToEdgeWrapping
    map.repeat.set(8, 1)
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
