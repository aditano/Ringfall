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
  private readonly hullDetail: THREE.Mesh[] = []
  private readonly rimLight: THREE.DirectionalLight
  private readonly fill: THREE.AmbientLight
  private readonly hemi: THREE.HemisphereLight
  private elapsed = 0
  private prevFog: THREE.Fog | THREE.FogExp2 | null = null
  private prevBackground: THREE.Color | THREE.Texture | null = null
  private active = false
  /** Major radius — large vs band thickness so CE scale reads (wedding profile unchanged). */
  private readonly major = 18
  /** Slow menu atmosphere spin (rad/s) — continuous, not fast. */
  private readonly ringSpin = 0.014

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
    // Continuous slow spin — menu atmosphere; camera drift stays gentle so hull detail reads
    this.ringPivot.rotation.y += dt * this.ringSpin
    this.planet.rotation.y += dt * 0.008
    this.stars.rotation.y += dt * 0.0015
    this.corona.lookAt(camera.position)

    const t = this.elapsed * 0.07
    // Close fly-around: ring as a massive CE curve (narrow path, never edge-on pipes)
    camera.position.set(
      -1.5 + Math.cos(t) * 1.6,
      5.2 + Math.sin(t * 0.5) * 0.7,
      13 + Math.sin(t * 0.35) * 1.0,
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

  /** Dress hull relief / inner terrain; keep procedural exterior panel map + Threshold. */
  dress(assets: RingfallAssets): void {
    if (this.outerShell) {
      const mat = this.outerShell.material as THREE.MeshStandardMaterial
      // Keep procedural CE-style panel map; borrow concrete normals for micro-relief
      const concrete = tiled(assets.concrete, 8, 4)
      mat.normalMap = concrete.normal
      mat.roughnessMap = concrete.rough
      mat.metalness = 0.88
      mat.roughness = 0.36
      mat.envMapIntensity = 0.45
      mat.normalScale.set(0.55, 0.55)
      mat.needsUpdate = true
    }
    for (const face of this.metalFaces) {
      const mat = face.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.concrete, 4, 40), {
        color: 0xffffff,
        metalness: 0.86,
        roughness: 0.34,
        envMapIntensity: 0.4,
        emissiveIntensity: 0.015,
        normalScale: 0.45,
      })
      mat.color.setHex(0x10151c)
    }
    for (const detail of this.hullDetail) {
      const mat = detail.material as THREE.MeshStandardMaterial
      const lit = mat.emissiveIntensity > 0.08
      dressStandard(mat, lit ? assets.forerunner : assets.concrete, {
        color: 0xffffff,
        metalness: lit ? 0.82 : 0.78,
        roughness: lit ? 0.28 : 0.4,
        envMapIntensity: 0.5,
        emissiveIntensity: lit ? mat.emissiveIntensity : 0.02,
        normalScale: 0.5,
      })
      if (!lit) mat.color.setHex(0x141a22)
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
   * Flat outer face = CE-style panelled metal; flat inner face = green terrain;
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
        color: 0x10151c,
        metalness: 0.88,
        roughness: 0.34,
        emissive: 0x030508,
        emissiveIntensity: 0.05,
      })

    // Outer cylindrical face — CE panel map (olive/charcoal + panel lines + light pips)
    const exteriorMap = this.buildExteriorMap()
    const outer = new THREE.Mesh(
      new THREE.CylinderGeometry(outerR, outerR, wallHeight, segments, 1, true),
      new THREE.MeshStandardMaterial({
        map: exteriorMap,
        color: 0xffffff,
        metalness: 0.88,
        roughness: 0.36,
        emissive: 0xa8c8e0,
        emissiveMap: exteriorMap,
        emissiveIntensity: 0.22,
      }),
    )
    outer.rotation.x = Math.PI / 2
    this.outerShell = outer
    g.add(outer)

    // Circumferential ridges + Forerunner hubs / panel lights (CE outer-hull read)
    this.addExteriorRelief(g, outerR, wallHeight, segments)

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
      new THREE.CylinderGeometry(outerR + 0.012, outerR + 0.012, 0.035, segments, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd0a0,
        transparent: true,
        opacity: 0.38,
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

  /**
   * Geometric CE exterior relief: circumferential panel ridges, radial seam ribs,
   * and sparse Forerunner hub lights (matches Halopedia HCE exterior surface read).
   */
  private addExteriorRelief(
    g: THREE.Group,
    outerR: number,
    wallHeight: number,
    segments: number,
  ): void {
    const ridgeMat = () =>
      new THREE.MeshStandardMaterial({
        color: 0x161c24,
        metalness: 0.82,
        roughness: 0.38,
        emissive: 0x040608,
        emissiveIntensity: 0.04,
      })
    const lightMat = () =>
      new THREE.MeshStandardMaterial({
        color: 0x2a3848,
        metalness: 0.85,
        roughness: 0.25,
        emissive: 0xb8d8f0,
        emissiveIntensity: 0.55,
      })

    // Circumferential ridges along the outer face (panel belts)
    const ridgeHeights = [-0.72, -0.28, 0.28, 0.72]
    for (const z of ridgeHeights) {
      const ridge = new THREE.Mesh(
        new THREE.CylinderGeometry(outerR + 0.028, outerR + 0.028, 0.055, segments, 1, true),
        ridgeMat(),
      )
      ridge.rotation.x = Math.PI / 2
      ridge.position.z = z * (wallHeight / 2)
      this.hullDetail.push(ridge)
      g.add(ridge)
    }

    // Wider mid-belt flange (CE structural band)
    const flange = new THREE.Mesh(
      new THREE.CylinderGeometry(outerR + 0.045, outerR + 0.045, 0.12, segments, 1, true),
      ridgeMat(),
    )
    flange.rotation.x = Math.PI / 2
    this.hullDetail.push(flange)
    g.add(flange)

    // Radial seam ribs + occasional hub plates with emissive centers
    const ribCount = 48
    for (let i = 0; i < ribCount; i++) {
      const angle = (i / ribCount) * Math.PI * 2
      const x = Math.cos(angle) * (outerR + 0.02)
      const y = Math.sin(angle) * (outerR + 0.02)

      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(0.045, 0.04, wallHeight * 0.92),
        ridgeMat(),
      )
      rib.position.set(x, y, 0)
      rib.rotation.z = angle
      this.hullDetail.push(rib)
      g.add(rib)

      // Every 4th rib: Forerunner circular hub + light pip (CE texture motif)
      if (i % 4 === 0) {
        const hub = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 0.055, 16),
          ridgeMat(),
        )
        hub.position.set(
          Math.cos(angle) * (outerR + 0.05),
          Math.sin(angle) * (outerR + 0.05),
          0,
        )
        // Flat face flush on outer hull (cylinder axis radial)
        hub.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0),
        )
        this.hullDetail.push(hub)
        g.add(hub)

        const pip = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), lightMat())
        pip.position.set(
          Math.cos(angle) * (outerR + 0.09),
          Math.sin(angle) * (outerR + 0.09),
          0,
        )
        this.hullDetail.push(pip)
        g.add(pip)
      }
    }

    // Sparse panel light strips between seams
    for (let i = 0; i < 16; i++) {
      const angle = ((i + 0.5) / 16) * Math.PI * 2
      const x = Math.cos(angle) * (outerR + 0.035)
      const y = Math.sin(angle) * (outerR + 0.035)
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.35), lightMat())
      strip.position.set(x, y, ((i % 3) - 1) * 0.45)
      strip.rotation.z = angle
      this.hullDetail.push(strip)
      g.add(strip)
    }
  }

  /**
   * Procedural CE outer-hull map: olive/charcoal panels, seam grid, rim lips,
   * circular hubs, and tiny light pips (Halopedia HCE exterior surface read).
   */
  private buildExteriorMap(): THREE.CanvasTexture {
    const w = 2048
    const h = 256
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!

    // Base olive-charcoal metal
    const base = ctx.createLinearGradient(0, 0, 0, h)
    base.addColorStop(0, '#2a3228')
    base.addColorStop(0.15, '#1a221c')
    base.addColorStop(0.5, '#12181a')
    base.addColorStop(0.85, '#1a221c')
    base.addColorStop(1, '#2a3228')
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)

    // Weathering mottling
    for (let i = 0; i < 180; i++) {
      const shade = 18 + Math.floor(Math.random() * 40)
      const green = shade + Math.floor(Math.random() * 18)
      ctx.fillStyle = `rgba(${shade}, ${green}, ${shade - 4}, ${0.08 + Math.random() * 0.18})`
      ctx.fillRect(Math.random() * w, Math.random() * h, 20 + Math.random() * 90, 6 + Math.random() * 28)
    }

    // Dense panel / greeble grid (CE exterior)
    const colW = 28
    const rowH = 16
    for (let x = 0; x < w; x += colW) {
      for (let y = 18; y < h - 18; y += rowH) {
        const inset = 1 + (Math.random() > 0.7 ? 1 : 0)
        const lit = Math.random() > 0.92
        const g = 22 + Math.floor(Math.random() * 28)
        ctx.fillStyle = lit
          ? `rgb(${g + 30}, ${g + 38}, ${g + 42})`
          : `rgb(${g - 4}, ${g + 6}, ${g})`
        ctx.fillRect(x + inset, y + inset, colW - inset * 2 - 1, rowH - inset * 2 - 1)
        // Recessed seam
        ctx.strokeStyle = 'rgba(0,0,0,0.55)'
        ctx.lineWidth = 1
        ctx.strokeRect(x + 0.5, y + 0.5, colW - 1, rowH - 1)
      }
    }

    // Major circumferential panel belts
    for (const y of [h * 0.28, h * 0.5, h * 0.72]) {
      ctx.fillStyle = 'rgba(8,10,12,0.65)'
      ctx.fillRect(0, y - 2, w, 4)
      ctx.fillStyle = 'rgba(70,85,78,0.35)'
      ctx.fillRect(0, y - 5, w, 2)
    }

    // Radial seam every ~64px
    for (let x = 0; x < w; x += 64) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'
      ctx.fillRect(x, 16, 2, h - 32)
      if (x % 256 === 0) {
        ctx.fillStyle = 'rgba(90,105,100,0.4)'
        ctx.fillRect(x - 1, 16, 4, h - 32)
      }
    }

    // Rim lips (top/bottom flange — lighter metal strip with rivet dots)
    for (const y of [0, h - 16]) {
      ctx.fillStyle = '#4a554c'
      ctx.fillRect(0, y, w, 16)
      ctx.fillStyle = '#2a322c'
      ctx.fillRect(0, y + 4, w, 8)
      for (let x = 6; x < w; x += 12) {
        ctx.fillStyle = '#0a0c0a'
        ctx.beginPath()
        ctx.arc(x, y + 8, 1.4, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Circular Forerunner hubs + radiating conduits
    const hubXs = [w * 0.12, w * 0.38, w * 0.62, w * 0.88]
    for (const hx of hubXs) {
      const hy = h * 0.5
      ctx.fillStyle = '#1e2820'
      ctx.beginPath()
      ctx.arc(hx, hy, 22, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#6a7870'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(hx, hy, 18, 0, Math.PI * 2)
      ctx.stroke()
      // Emissive center
      const glow = ctx.createRadialGradient(hx, hy, 1, hx, hy, 12)
      glow.addColorStop(0, 'rgba(220,235,255,0.95)')
      glow.addColorStop(0.4, 'rgba(160,190,210,0.55)')
      glow.addColorStop(1, 'rgba(40,50,55,0)')
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(hx, hy, 12, 0, Math.PI * 2)
      ctx.fill()
      // Segment ticks
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2
        ctx.strokeStyle = 'rgba(180,200,210,0.5)'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.moveTo(hx + Math.cos(ang) * 10, hy + Math.sin(ang) * 10)
        ctx.lineTo(hx + Math.cos(ang) * 20, hy + Math.sin(ang) * 20)
        ctx.stroke()
      }
    }

    // Tiny light pips scattered across panels
    for (let i = 0; i < 420; i++) {
      const px = Math.random() * w
      const py = 20 + Math.random() * (h - 40)
      const bright = Math.random() > 0.85
      ctx.fillStyle = bright
        ? 'rgba(230,240,255,0.95)'
        : 'rgba(140,160,170,0.55)'
      ctx.fillRect(px, py, bright ? 2.2 : 1.4, bright ? 2.2 : 1.4)
    }

    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.wrapS = THREE.RepeatWrapping
    map.wrapT = THREE.ClampToEdgeWrapping
    map.repeat.set(6, 1)
    map.anisotropy = 8
    return map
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
