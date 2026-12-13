import * as THREE from 'three'
import { dressStandard, type RingfallAssets, type TextureSet } from '../rendering/AssetLibrary'

/**
 * Halo: Combat Evolved–inspired title backdrop.
 * Composition: standing on the ring — local terrain, the far arc rising
 * through the sky, and a gas giant beyond. Not a floating exterior torus.
 * Original procedural geometry + Poly Haven textures only.
 */
export class HaloCEMenuWorld {
  readonly root = new THREE.Group()
  private readonly vista = new THREE.Group()
  private readonly stars: THREE.Points
  private readonly planet: THREE.Mesh
  private readonly moon: THREE.Mesh
  private ground: THREE.Mesh | null = null
  private innerBand: THREE.Mesh | null = null
  private arcShell: THREE.Mesh | null = null
  private readonly hills: THREE.Mesh[] = []
  private readonly rocks: THREE.Mesh[] = []
  private readonly fill: THREE.AmbientLight
  private readonly hemi: THREE.HemisphereLight
  private readonly sun: THREE.DirectionalLight
  private readonly bounce: THREE.DirectionalLight
  private elapsed = 0
  private prevFog: THREE.Fog | THREE.FogExp2 | null = null
  private prevBackground: THREE.Color | THREE.Texture | null = null
  private active = false

  constructor(private scene: THREE.Scene) {
    this.root.name = 'HaloCEMenuWorld'
    this.root.visible = false

    // Daylight on the ring — warm sun, cool sky bounce
    this.fill = new THREE.AmbientLight(0x6a7a88, 0.32)
    this.root.add(this.fill)
    this.hemi = new THREE.HemisphereLight(0x9ec8ff, 0x3a4a28, 0.72)
    this.root.add(this.hemi)
    this.sun = new THREE.DirectionalLight(0xfff0d8, 1.55)
    this.sun.position.set(-28, 42, 18)
    this.root.add(this.sun)
    this.bounce = new THREE.DirectionalLight(0xb8d0ff, 0.35)
    this.bounce.position.set(20, 8, -30)
    this.root.add(this.bounce)

    this.root.add(this.buildSkyDome())

    this.stars = this.buildStars()
    this.root.add(this.stars)

    this.planet = this.buildGasGiant()
    // Threshold-like: hangs beyond the far arc in the upper sky
    this.planet.position.set(55, 55, -160)
    this.planet.scale.setScalar(1.45)
    this.root.add(this.planet)

    this.moon = this.buildMoon()
    this.moon.position.set(-42, 40, -95)
    this.root.add(this.moon)

    this.vista.add(this.buildGround())
    this.vista.add(this.buildHills())
    this.vista.add(this.buildRingArc())
    this.vista.add(this.buildNearRocks())
    this.root.add(this.vista)

    scene.add(this.root)
  }

  show(): void {
    if (this.active) return
    this.active = true
    this.root.visible = true
    this.prevFog = (this.scene.fog as THREE.Fog | THREE.FogExp2 | null) ?? null
    this.prevBackground = this.scene.background as THREE.Color | THREE.Texture | null
    // Soft distance haze like CE outdoor vistas
    this.scene.fog = new THREE.Fog(0x7a96b0, 100, 320)
    this.scene.background = new THREE.Color(0x5a7a98)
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

  /** Slow heroic drift across the ring surface toward the distant arc. */
  updateCamera(camera: THREE.PerspectiveCamera, dt: number): void {
    this.elapsed += dt
    this.planet.rotation.y += dt * 0.012
    this.moon.rotation.y += dt * 0.02
    this.stars.rotation.y += dt * 0.0015

    const t = this.elapsed * 0.07
    // Eye-height on the ring surface, looking out along the bowl
    camera.position.set(
      -2 + Math.sin(t) * 1.2,
      2.8 + Math.sin(t * 0.65) * 0.15,
      22 + Math.cos(t * 0.5) * 0.9,
    )
    camera.lookAt(18, 18, -55)
    const nextFov = THREE.MathUtils.damp(camera.fov, 60, 3.2, dt)
    if (Math.abs(camera.fov - nextFov) > 0.04) {
      camera.fov = nextFov
      camera.updateProjectionMatrix()
    }
  }

  /** Apply Poly Haven CC0 surfaces once the library finishes streaming. */
  dress(assets: RingfallAssets): void {
    if (this.ground) {
      const mat = this.ground.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.grass, 28, 28), {
        color: 0xffffff,
        metalness: 0.02,
        roughness: 0.92,
        envMapIntensity: 0.35,
        emissiveIntensity: 0.02,
        normalScale: 0.85,
      })
    }
    if (this.innerBand) {
      const mat = this.innerBand.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.grass, 18, 4), {
        color: 0xffffff,
        metalness: 0.03,
        roughness: 0.9,
        envMapIntensity: 0.4,
        emissiveIntensity: 0.04,
        normalScale: 0.7,
      })
    }
    if (this.arcShell) {
      const mat = this.arcShell.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.concrete, 48, 3), {
        color: 0xffffff,
        metalness: 0.55,
        roughness: 0.48,
        envMapIntensity: 0.85,
        emissiveIntensity: 0.03,
        normalScale: 0.55,
      })
    }
    for (const hill of this.hills) {
      const mat = hill.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.rock, 4, 4), {
        color: 0xffffff,
        metalness: 0.04,
        roughness: 0.9,
        envMapIntensity: 0.3,
        emissiveIntensity: 0.01,
        normalScale: 0.9,
      })
    }
    for (const rock of this.rocks) {
      const mat = rock.material as THREE.MeshStandardMaterial
      dressStandard(mat, tiled(assets.rock, 2, 2), {
        color: 0xffffff,
        metalness: 0.05,
        roughness: 0.88,
        envMapIntensity: 0.28,
        emissiveIntensity: 0.01,
        normalScale: 1,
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

  private buildSkyDome(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(280, 48, 24)
    const canvas = document.createElement('canvas')
    canvas.width = 4
    canvas.height = 256
    const ctx = canvas.getContext('2d')!
    const grd = ctx.createLinearGradient(0, 0, 0, 256)
    // Horizon haze → blue → near-space
    grd.addColorStop(0, '#c8d8e8')
    grd.addColorStop(0.35, '#6a9cc8')
    grd.addColorStop(0.62, '#2a4a78')
    grd.addColorStop(1, '#060a14')
    ctx.fillStyle = grd
    ctx.fillRect(0, 0, 4, 256)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshBasicMaterial({
      map,
      side: THREE.BackSide,
      depthWrite: false,
    })
    return new THREE.Mesh(geo, mat)
  }

  private buildStars(): THREE.Points {
    const count = 1800
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      // Upper hemisphere only — stars wash out near the bright horizon
      const r = 160 + Math.random() * 100
      const theta = Math.random() * Math.PI * 2
      const phi = Math.random() * Math.PI * 0.42
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = 40 + r * Math.cos(phi)
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      const c = 0.75 + Math.random() * 0.25
      colors[i * 3] = c
      colors[i * 3 + 1] = c
      colors[i * 3 + 2] = 1
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.55,
        vertexColors: true,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    )
  }

  private buildGasGiant(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(22, 64, 40)
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 256
    const ctx = canvas.getContext('2d')!
    const bands = [
      ['#c4783a', 0],
      ['#e8a868', 0.12],
      ['#a85828', 0.22],
      ['#d4924a', 0.34],
      ['#8a4020', 0.48],
      ['#c87840', 0.58],
      ['#f0c890', 0.7],
      ['#b06030', 0.82],
      ['#6a3018', 1],
    ] as const
    for (let i = 0; i < bands.length - 1; i++) {
      const y0 = bands[i]![1] * 256
      const y1 = bands[i + 1]![1] * 256
      const g = ctx.createLinearGradient(0, y0, 0, y1)
      g.addColorStop(0, bands[i]![0])
      g.addColorStop(1, bands[i + 1]![0])
      ctx.fillStyle = g
      ctx.fillRect(0, y0, 512, y1 - y0 + 1)
    }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(255,220,180,${0.03 + Math.random() * 0.06})`
      ctx.beginPath()
      ctx.ellipse(Math.random() * 512, Math.random() * 256, 40 + Math.random() * 80, 4 + Math.random() * 10, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshStandardMaterial({
      map,
      roughness: 0.95,
      metalness: 0,
      emissive: 0x402010,
      emissiveIntensity: 0.12,
    })
    const mesh = new THREE.Mesh(geo, mat)
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(23.2, 32, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffc090,
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    )
    mesh.add(atmo)
    return mesh
  }

  private buildMoon(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(3.2, 24, 16)
    const mat = new THREE.MeshStandardMaterial({
      color: 0xb0b8c0,
      roughness: 0.92,
      metalness: 0.05,
      emissive: 0x101418,
      emissiveIntensity: 0.08,
    })
    return new THREE.Mesh(geo, mat)
  }

  private buildGround(): THREE.Group {
    const g = new THREE.Group()
    // Slightly cupped surface suggesting ring curvature underfoot
    const geo = new THREE.PlaneGeometry(260, 260, 48, 48)
    const pos = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const cup = (x * x + y * y) * 0.00035
      const ripples = Math.sin(x * 0.08) * Math.cos(y * 0.06) * 0.55
      pos.setZ(i, cup + ripples)
    }
    geo.computeVertexNormals()
    const mat = new THREE.MeshStandardMaterial({
      color: 0x4a6a3a,
      roughness: 0.92,
      metalness: 0.02,
      emissive: 0x102010,
      emissiveIntensity: 0.05,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = -0.2
    this.ground = mesh
    g.add(mesh)

    // Near cliff / drop suggesting the ring edge off to the right
    const cliff = new THREE.Mesh(
      new THREE.BoxGeometry(8, 18, 120),
      new THREE.MeshStandardMaterial({
        color: 0x5a6058,
        roughness: 0.88,
        metalness: 0.08,
      }),
    )
    cliff.position.set(52, -6, -20)
    cliff.rotation.z = -0.08
    this.hills.push(cliff)
    g.add(cliff)

    return g
  }

  private buildHills(): THREE.Group {
    const g = new THREE.Group()
    // Low ridgelines — keep midground clear so the sky arc reads
    const spots: [number, number, number, number, number][] = [
      [-55, -40, 28, 4, 14],
      [-30, -85, 36, 5.5, 18],
      [10, -110, 42, 6, 22],
      [48, -75, 24, 4.5, 16],
      [-70, -100, 30, 5, 16],
    ]
    for (const [x, z, sx, sy, sz] of spots) {
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(1, 20, 14),
        new THREE.MeshStandardMaterial({
          color: 0x5a6a48,
          roughness: 0.9,
          metalness: 0.03,
          emissive: 0x152010,
          emissiveIntensity: 0.04,
        }),
      )
      hill.position.set(x, sy * 0.35, z)
      hill.scale.set(sx, sy, sz)
      this.hills.push(hill)
      g.add(hill)
    }
    return g
  }

  private buildNearRocks(): THREE.Group {
    const g = new THREE.Group()
    const spots: [number, number, number, number][] = [
      [-5, 10, 0.9, 0.55],
      [4, 13, 0.7, 0.4],
      [-10, 18, 0.8, 0.5],
    ]
    for (const [x, z, s, h] of spots) {
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1, 0),
        new THREE.MeshStandardMaterial({
          color: 0x6a6e68,
          roughness: 0.86,
          metalness: 0.06,
        }),
      )
      rock.position.set(x, h * 0.5, z)
      rock.scale.set(s, h, s * 0.85)
      rock.rotation.set(Math.random(), Math.random(), Math.random())
      this.rocks.push(rock)
      g.add(rock)
    }
    return g
  }

  /**
   * Far side of the ring as a sky ribbon — CE surface silhouette.
   * Open ribbon strip (no extrusion end-caps) along a horizon-to-horizon curve.
   */
  private buildRingArc(): THREE.Group {
    const g = new THREE.Group()
    // Endpoints sit on the local horizon so the arc reads as our world, not a prop
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-160, -2, 10),
      new THREE.Vector3(-105, 16, -45),
      new THREE.Vector3(-40, 42, -85),
      new THREE.Vector3(35, 52, -95),
      new THREE.Vector3(110, 34, -70),
      new THREE.Vector3(170, 2, -5),
    ])

    const shell = new THREE.Mesh(
      buildRibbonGeometry(path, 48, 6.5, 160),
      new THREE.MeshStandardMaterial({
        color: 0x7a8898,
        metalness: 0.62,
        roughness: 0.4,
        emissive: 0x243448,
        emissiveIntensity: 0.22,
        side: THREE.DoubleSide,
      }),
    )
    this.arcShell = shell
    g.add(shell)

    const inner = new THREE.Mesh(
      buildRibbonGeometry(path, 38, 0.5, 160),
      new THREE.MeshStandardMaterial({
        color: 0x3f7048,
        metalness: 0.08,
        roughness: 0.84,
        emissive: 0x1a4028,
        emissiveIntensity: 0.2,
        side: THREE.DoubleSide,
      }),
    )
    // Camera-facing land strip on the inner surface
    inner.position.add(new THREE.Vector3(0, 0.8, 3.5))
    this.innerBand = inner
    g.add(inner)

    const glow = new THREE.Mesh(
      new THREE.TubeGeometry(path, 80, 0.7, 8, false),
      new THREE.MeshBasicMaterial({
        color: 0xb0dcff,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    glow.position.z += 4
    g.add(glow)

    return g
  }
}

/** Open rectangular ribbon along a curve — no end-cap spikes. */
function buildRibbonGeometry(
  path: THREE.CatmullRomCurve3,
  width: number,
  thickness: number,
  segments: number,
): THREE.BufferGeometry {
  const frames = path.computeFrenetFrames(segments, false)
  const halfW = width * 0.5
  const halfT = thickness * 0.5
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let i = 0; i <= segments; i++) {
    const u = i / segments
    const point = path.getPointAt(u)
    const N = frames.normals[i]!
    const B = frames.binormals[i]!
    // Four corners of the rectangular cross-section
    const corners = [
      point.clone().addScaledVector(B, -halfW).addScaledVector(N, -halfT),
      point.clone().addScaledVector(B, halfW).addScaledVector(N, -halfT),
      point.clone().addScaledVector(B, halfW).addScaledVector(N, halfT),
      point.clone().addScaledVector(B, -halfW).addScaledVector(N, halfT),
    ]
    for (let c = 0; c < 4; c++) {
      const p = corners[c]!
      positions.push(p.x, p.y, p.z)
      normals.push(N.x, N.y, N.z)
      uvs.push(u * 8, c < 2 ? 0 : 1)
    }
    if (i < segments) {
      const a = i * 4
      const b = (i + 1) * 4
      // two long faces (inner / outer) + two edge faces
      indices.push(a, b, a + 1, a + 1, b, b + 1)
      indices.push(a + 3, a + 2, b + 3, a + 2, b + 2, b + 3)
      indices.push(a, a + 3, b, a + 3, b + 3, b)
      indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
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
