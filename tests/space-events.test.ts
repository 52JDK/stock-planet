import { expect, it, vi } from 'vitest'
import { PerspectiveCamera, Scene, Mesh, Points } from 'three'
import { createSpaceEvents } from '../src/engine/spaceEvents'

it('深空流星、绕地月球与高轨反光在全景下正常更新，并在减弱动效或近地视图下自动隐藏', () => {
  vi.stubGlobal('window', { devicePixelRatio: 2 })
  try {
    const scene = new Scene()
    const camera = new PerspectiveCamera(42, 16 / 9, 0.5, 4800)
    camera.position.set(0, 0, 500)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()

    const events = createSpaceEvents(scene)
    events.setPixelRatio(2)

    let meteorMesh: Mesh | undefined
    let flarePoints: Points | undefined
    const meshes: Mesh[] = []
    scene.traverse((o) => {
      if (o instanceof Mesh) {
        meshes.push(o)
        if (o.geometry.hasAttribute('aAlpha')) meteorMesh = o
      }
      if (o instanceof Points) flarePoints = o
    })
    expect(meteorMesh).toBeDefined()
    expect(flarePoints).toBeDefined()
    expect(meshes.length).toBeGreaterThanOrEqual(4)
    const celestialMeshes = meshes.filter((m) => m !== meteorMesh)

    // Default panoramic orbit (deepSpace = 0) keeps Moon and Sun hidden so the globe stays uncluttered.
    events.update(camera, 0.05, 1, 1, false, 0)
    expect(celestialMeshes.every((m) => !m.visible)).toBe(true)

    // Advance past initial meteor cooldown (~2.4s) in deep-space orbit: Moon, Sun, and meteors appear.
    for (let i = 0; i < 60; i++) {
      events.update(camera, 0.05, 1, 1, false, 0.5)
    }
    expect(meteorMesh!.visible).toBe(true)
    expect(celestialMeshes.every((m) => m.visible)).toBe(true)
    const alphaAttr = meteorMesh!.geometry.getAttribute('aAlpha')
    const maxAlpha = Math.max(...Array.from(alphaAttr.array as Float32Array))
    expect(maxAlpha).toBeGreaterThan(0)

    // Calm mode hides animated meteors and satellite flare.
    events.update(camera, 0.05, 1, 1, true, 0.5)
    expect(meteorMesh!.visible).toBe(false)
    expect(flarePoints!.visible).toBe(false)

    // Near-ground view (farView = 0) hides ambient space events.
    events.update(camera, 0.05, 0, 0, false, 0)
    expect(meteorMesh!.visible).toBe(false)
    expect(flarePoints!.visible).toBe(false)
  } finally {
    vi.unstubAllGlobals()
  }
})
