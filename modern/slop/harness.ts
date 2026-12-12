import { sight } from './visibility.ts'
import * as T from 'three'
import { Parts } from './geometry.ts'
import { facility } from './facility.ts'
import { problems } from './problems.ts'
import { instruments } from './instruments.ts'
import type { Game } from './rules.ts'
import type { ViewExtras } from './render.ts'

export function harness() {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false })
  if (!gl) return
  const renderer = new T.WebGLRenderer({ canvas, context: gl })
  renderer.autoClear = false
  const scene = new T.Scene(),
    hand = new T.Scene()
  const camera = new T.PerspectiveCamera(48, 1, 0.023, 23)
  const close = new T.PerspectiveCamera(48, 1, 0.023, 3)
  scene.fog = new T.FogExp2(0x122b43, 0.095)
  renderer.setClearColor(0x101f32)
  function lights(s: T.Scene) {
    const key = new T.DirectionalLight(0xffdfbe, 2.38)
    key.position.set(-2, 4, 2)
    const rim = new T.DirectionalLight(0x55eaff, 2.1)
    rim.position.set(2, 1, -3)
    s.add(new T.HemisphereLight(0xd5ecff, 0x546584, 1.25), key, rim)
  }
  lights(scene)
  lights(hand)
  const lamp = new T.PointLight(0x69f8ff, 1.3, 4, 1.5)
  const emergency = new T.PointLight(0xff4718, 2.2, 4, 1.7)
  scene.add(lamp, emergency)
  let mask = new Uint8Array(0)
  const world = new Parts(scene, 2),
    model = new Parts(hand)
  const architecture = facility(world),
    actors = problems(world),
    tool = instruments(model)
  const target = new T.WebGLRenderTarget(288, 180)
  const deck = new T.Mesh(
    new T.PlaneGeometry(44, 44),
    new T.ShaderMaterial({
      uniforms: { mirror: { value: target.texture }, resolution: { value: new T.Vector2(1, 1) }, pulse: { value: 0 } },
      vertexShader: `varying vec3 pos;
   void main(){vec4 wp=modelMatrix*vec4(position,1.);pos=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}`,
      fragmentShader: `uniform sampler2D mirror;uniform vec2 resolution;uniform float pulse;varying vec3 pos;
  void main(){
    vec2 st=gl_FragCoord.xy/resolution;
    float grain=fract(sin(dot(floor(pos.xz*244.),vec2(31.1,17.3)))*45894.);
    vec2 uv=vec2(st.x,1.-st.y)+vec2(.001,.009)*(grain-.5);
    vec3 reflection=texture2D(mirror,uv).rgb*.5;
    reflection+=.25*(texture2D(mirror,uv+vec2(.002,.008)).rgb+texture2D(mirror,uv-vec2(.002,.008)).rgb);
    vec2 border=abs(fract(pos.xz)-.5);
    float edge=max(border.x,border.y);
    float fresnel=1.-normalize(cameraPosition-pos).y;
    float shine=.22+.52*fresnel;
    vec3 col=vec3(.014,.029,.047)+reflection*shine+grain*.007;
    col*=1.-.64*smoothstep(.489,.499,edge);
    if(edge>.48&&edge<.484)col+=.036;
    if(abs(abs(pos.x-6.5)-.86)<.018&&pos.z>51.&&pos.z<59.) col=vec3(.96,.31,.032)*(.66+.32*pulse);
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
  }`,
    }),
  )
  deck.rotation.x = -Math.PI / 2
  scene.add(deck)
  const ceiling = new T.Mesh(new T.PlaneGeometry(44, 44), new T.MeshBasicMaterial({ color: 0x111c28 }))
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.y = 1.65
  scene.add(ceiling)
  let lastReflection = -100,
    angle = 0,
    lastX = 0,
    lastY = 0
  let quality = 1,
    frames = 0,
    elapsed = 0,
    previous = 0
  return (ctx: CanvasRenderingContext2D, g: Game, v: ViewExtras) => {
    if (gl.isContextLost()) return false
    const { width, height } = ctx.canvas,
      aspect = width / height
    const now = performance.now()
    if (previous) {
      elapsed += Math.min(120, now - previous)
      if (++frames === 14) {
        quality = T.MathUtils.clamp(quality + (elapsed > 560 ? -0.18 : elapsed < 285 ? 0.07 : 0), 0.64, 1)
        elapsed = frames = 0
      }
    }
    previous = now
    const w = Math.round(width * quality),
      h = Math.round(height * quality)
    if (w !== canvas.width || h !== canvas.height) {
      lastReflection = -100
      renderer.setSize(w, h, false)
      target.setSize(Math.round(w * 0.34), Math.round(h * 0.34))
      deck.material.uniforms.resolution.value.set(w, h)
      for (const cam of [camera, close]) {
        cam.aspect = aspect
        cam.fov = T.MathUtils.radToDeg(2 * Math.atan(0.66 / aspect))
        cam.updateProjectionMatrix()
      }
    }
    const t = g.tic / 70,
      p = g.player
    if (mask.length !== g.level.walls.length) mask = new Uint8Array(g.level.walls.length)
    sight(g, mask)
    world.begin()
    architecture(g, t, mask)
    actors(g, t, mask)
    world.end()
    model.begin()
    tool(g, v, t, aspect === 1)
    model.end()
    const eye = 0.67 + (v.toolBob?.y ?? 0) * 0.002
    camera.rotation.y = -p.angle - Math.PI / 2
    camera.position.set(p.x, -eye, p.y)
    ceiling.position.set(p.x, 1.65, p.y)
    deck.position.set(p.x, 0, p.y)
    deck.material.uniforms.pulse.value = Math.cos(t * 2)
    lamp.position.set(p.x, 0.98, p.y)
    lamp.intensity = p.toolFrame === 1 ? 4 : 1.2
    emergency.position.set(p.x + Math.cos(p.angle) * 2, 1.22, p.y + Math.sin(p.angle) * 2)
    emergency.intensity = p.context < 25 ? 3 + 2 * Math.sin(t * 7) : 0.42
    deck.visible = false
    if (
      quality > 0.85 ||
      g.tic < lastReflection ||
      g.tic - lastReflection > 14 ||
      Math.abs(angle - p.angle) > 0.09 ||
      Math.hypot(lastX - p.x, lastY - p.y) > 0.16
    ) {
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene, camera)
      lastReflection = g.tic
      angle = p.angle
      lastX = p.x
      lastY = p.y
    }
    camera.position.y = eye
    deck.visible = true
    renderer.setRenderTarget(null)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.clearDepth()
    renderer.render(hand, close)
    ctx.drawImage(canvas, 0, 0, width, height)
    return true
  }
}
