import * as T from 'three'
import { clamp, rnd, smooth } from './calendar.ts'
import { offset, type Course } from './course.ts'
import { bodyYaw, type Car } from './drive.ts'
import { uniforms } from './sea.ts'
export type Trace = (tick: number) => Car | undefined
const drops = 340,
  steps = 36
function stream(count: number, size: number) {
  const b = new T.BufferAttribute(new Float32Array(count * size), size)
  b.setUsage(T.DynamicDrawUsage)
  return b
}
// Animation samples the previous wheel poses at physics ticks. Nothing is
// integrated at render time, even in slow motion or when scrubbing a replay.
function residue(npc: boolean) {
  const style = { value: new T.Vector3() }
  const group = new T.Group()
  const cloud = new T.BufferGeometry(),
    pos = stream(drops, 3),
    params = stream(drops, 4)
  cloud.setAttribute('position', pos)
  cloud.setAttribute('shape', params)
  const pointMat = new T.ShaderMaterial({
    uniforms: { ...uniforms, style, height: { value: 1 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 shape;
      varying vec3 state;
      uniform float height;
      void main(){
        vec4 p=viewMatrix*vec4(position,1.);
        state=shape.yzw;
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(height*shape.x/max(.1,-p.z),.5,360.);
      }`,
    fragmentShader: `
      uniform vec3 style;
      uniform float clock;
      uniform sampler2D noiseMap;
      varying vec3 state;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float d=length(p)*2.;
        if(d>1.)discard;
        float k=state.y;
        if(k>=2.){
          float a=1.-smoothstep(.12,.98,d);
          gl_FragColor=vec4(mix(vec3(1.,.397,.044),vec3(1.,1.,.81),a),a*state.x);
        }else{
          if(style.x>0.){
            // Sample density through a rolling eddy. Vertical shear carries the
            // upper layers outwards while fresh tire dust hangs near the road.
            float age=state.z;
            vec2 q=p*2.;
            float spin=(k-.5)*age*9.+.65*(1.-d);
            vec2 r=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*q;
            vec2 uv=r*.16+vec2(k*3.,k+age*.13);
            vec2 flow=texture2D(noiseMap,uv).ba-.5;
            uv+=flow*.084;
            float density=0., shade=0.;
            float wisps=texture2D(noiseMap,uv*2.53+age*.11).b-.5;
            float radial=dot(q,q)-.82*flow.x-.44*flow.y-.38*wisps;
            for(int j=0;j<5;j++){
              float z=float(j)*.32-.64;
              vec4 n=texture2D(noiseMap,uv+vec2(z*.038,z*.072));
              float vapor=.68-radial-z*z+1.18*(n.b-.5)+.52*(n.a-.5);
              float layer=smoothstep(-.19,.48,vapor);
              density+=layer;
              shade+=layer*(n.b-.5);
            }
            if(density<.01)discard;
            float light=.37-q.y*.49+q.x*.12+shade*.44+flow.x*.58-.061*density;
            vec3 paint=mix(vec3(.09,.03,.095),vec3(.49,.035,.14),smoothstep(.05,.52,light));
            paint=mix(paint,vec3(.94,.105,.255),smoothstep(.49,.66,light));
            paint=mix(paint,vec3(1.,.48,.21),smoothstep(.7,.94,light)*k);
            float rim=smoothstep(.1,.65,density)*(1.-smoothstep(.81,1.48,density));
            paint=mix(paint,vec3(.08,1.,.88),rim*smoothstep(.38,.68,light)*smoothstep(-.16,.1,wisps+flow.x));
            float opacity=(1.-exp(-density*.49))*(1.-smoothstep(.78,1.,d));
            gl_FragColor=vec4(paint,opacity*min(1.,state.x*3.85));
          }else{
          float turbul=texture2D(noiseMap,.39*p+k+vec2(clock*.117,.027*clock)).b;
          float fine=texture2D(noiseMap,.89*p-k+vec2(clock*.04,-clock*.07)).r;
          float a=1.-smoothstep(.04,1.,d+.54*(turbul-.5)+.22*(fine-.5));
          gl_FragColor=vec4(mix(vec3(.59,.703,.722),vec3(.99,.967,.89),clamp(turbul-p.y*.55,0.,1.)),a*state.x*1.24);
          }
        }
      }`,
  })
  const smoke = new T.Points(cloud, pointMat)
  smoke.frustumCulled = false
  smoke.renderOrder = 4
  const marks = new T.BufferGeometry(),
    spots = stream(steps * 4, 3),
    paint = stream(steps * 4, 2)
  marks.setAttribute('position', spots)
  marks.setAttribute('uv', paint)
  const index: number[] = []
  for (let j = 0; j < 2; j++)
    for (let i = 1; i < steps; i++) {
      const b = 2 * steps * j + 2 * i
      index.push(b - 2, b - 1, b, b, b - 1, b + 1)
    }
  marks.setIndex(index)
  const mat = new T.ShaderMaterial({
    uniforms: { style },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `
    varying vec2 vUv;
    void main(){vUv=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader: `
    uniform vec3 style;
    varying vec2 vUv;
    void main(){
      float d=1.-smoothstep(.22,.5,abs(vUv.x-.5));
      vec3 pigment=vec3(.03,.052,.049);
      float stroke=step(.26,abs(vUv.x-.5))*style.x;
      pigment=mix(pigment,mix(vec3(.14,.94,1.),vec3(.8,1.,.11),style.y),stroke);
      gl_FragColor=vec4(pigment,max(d,stroke)*vUv.y);
    }`,
  })
  const rubber = new T.Mesh(marks, mat)
  rubber.frustumCulled = false
  rubber.renderOrder = 1
  group.add(smoke, rubber)
  const random = Array.from({ length: drops * 6 }, (_, i) => rnd(i * 139 + 8917))
  function update(t: Course, c: Car, h: number, trace?: Trace) {
    pointMat.uniforms.height.value = h
    let written = 0,
      skid = false
    for (let i = 0; i < steps; i++) {
      const ago = 2 * i + (c.ticks % 2)
      const prev = trace?.(Math.max(0, c.ticks - ago))
      const car = prev && prev.resets === c.resets ? prev : c
      const start = smooth(1, 4, car.v) * smooth(19, 5, car.v) * smooth(1.1, 5, car.accel)
      const drift = smooth(0.08, 0.67, Math.abs(car.slip))
      const braking = smooth(-4, -15, car.accel)
      const power = Math.max(
        0.83 * start,
        drift,
        braking * 0.72,
        car.ticks - car.railAt < 2 ? 0.55 * car.impact : 0,
      )
      const tireYaw = bodyYaw(car)
      const cos = Math.cos(tireYaw),
        sin = Math.sin(tireYaw)
      const age = ago / 120
      for (let j = 0; j < 2; j++) {
        const side = j ? 1 : -1
        const x = -1.65 * cos - 0.913 * side * sin,
          u = car.u - 1.65 * sin + 0.913 * side * cos
        const p = t.at(car.s + x)
        const alpha = npc
          ? 0.31 * power * (1 - smooth(0.07, 0.29, age))
          : power * 0.83 * (1 - smooth(0.24, 0.59, age))
        if (power > 0.015) skid = true
        for (let k = 0; k < 2; k++) {
          const q = offset(p, u + (k - 0.5) * (0.43 + 0.22 * style.value.x * drift), 0.031)
          const id = 2 * (j * steps + i) + k
          spots.setXYZ(id, q.x, q.y, q.z)
          paint.setXY(id, k, alpha)
        }
        if (alpha > 0.014 && car.v > 1 && written < drops) {
          for (let z = 0; z < 2; z++) {
            const ri = ((Math.max(0, Math.floor(car.ticks * 0.5)) * 13 + z * 31 + 131 * j) % drops) * 6
            const painted = style.value.x > 0 && drift > 0
            const width = painted
              ? (0.36 + Math.sqrt(age) * (2.6 + random[ri] * 1.35)) * (z ? 0.86 : 1.36) * (1 + 0.36 * drift)
              : 0.32 + Math.sqrt(age) * (1.8 + random[ri] * 1.95)
            const posSide =
              u +
              (random[ri + 1] - 0.5) * width * (painted ? 0.42 : 1) +
              age * side * (3.6 + 2.9 * drift) +
              (painted ? Math.sin(age * 16) * age * side * 1.8 : 0) +
              (painted ? side * width * 0.16 : 0) +
              age * Math.sin(age * 15 + side * 2) * 1.24 +
              age * car.side * 0.39
            const cp = offset(
              p,
              posSide,
              painted
                ? 0.14 + width * (0.15 + 0.1 * random[ri + 2]) + age * 1.5
                : 0.21 + age * (0.86 + 3.49 * random[ri + 2]) + age * age * 1.7,
              -0.29 + age * (random[ri + 3] - 0.41) * 2.4,
            )
            pos.setXYZ(written, cp.x, cp.y, cp.z)
            params.setXYZW(
              written,
              npc ? width * 0.74 : width,
              alpha * (0.166 + 0.24 * random[ri + 4]),
              random[ri + 5],
              age,
            )
            written++
          }
        }
      }
      if (age < 0.125 && car.ticks - car.railAt < 2 && car.impact > 0.06 && Math.abs(car.u) > 5.4) {
        const side = Math.sign(car.u)
        for (let j = 0; j < 5 * car.impact && written < drops; j++) {
          const ri = ((j * 13 + car.railAt * 73) % drops) * 6
          const a = (c.ticks - car.railAt) / 120 + random[ri] * 0.038,
            hot = smooth(0.135, 0.01, a)
          const cp = offset(
            t.at(car.s + car.contact),
            side * (8.68 - a * (1 + random[ri + 1] * 8)),
            0.146 + a * (2 + random[ri + 2] * 9) - 9.81 * a * a * 0.5,
            a * random[ri + 3] * 17,
          )
          pos.setXYZ(written, cp.x, cp.y, cp.z)
          params.setXYZW(written, 0.018 + random[ri + 4] * 0.094 * car.impact, hot, 2, age)
          written++
        }
      }
    }
    cloud.setDrawRange(0, written)
    rubber.visible = skid
    smoke.visible = written > 0
    if (written) {
      pos.needsUpdate = true
      params.needsUpdate = true
    }
    if (skid) {
      spots.needsUpdate = true
      paint.needsUpdate = true
    }
  }
  return { style, group, update, pointHeight: pointMat.uniforms.height }
}
function exhaust() {
  // Narrow, tapered wake of superheated exhaust. Edge strips flash in
  // the same chartreuse as the filled charge meter and the diffuser.
  const glow = { value: 0 },
    velocity = { value: 0 }
  const geo = new T.BufferGeometry()
  const verts: number[] = [],
    tex: number[] = [],
    idx: number[] = []
  function ribbon(
    x0: number,
    y: number,
    z: number,
    length: number,
    w0: number,
    w1: number,
    mode: number,
    vertical = false,
  ) {
    const k = verts.length / 3
    for (let i = 0; i <= 12; i++) {
      const q = i / 12
      for (let j = -1; j <= 1; j += 2) {
        const w = j * (w0 * (1 - q) + q * w1)
        verts.push(x0 - length * q, y + (vertical ? w : 0), z + (vertical ? 0 : w))
        tex.push(q, j, mode)
      }
      if (i) {
        const a = k + i * 2
        idx.push(a - 2, a - 1, a, a, a - 1, a + 1)
      }
    }
  }
  ribbon(-2.418, 0.592, 0, 1.69, 0.089, 0.185, 1)
  ribbon(-2.418, 0.592, 0, 1.69, 0.085, 0.181, 1, true)
  ribbon(-2.055, 0.089, 0, 3.28, 0.831, 1.51, 2)
  for (const j of [-1, 1]) {
    ribbon(-2.32, 0.182, 0.65 * j, 2.96, 0.061, 0.014, 0)
    ribbon(-2.37, 0.226, 0.715 * j, 2.42, 0.031, 0.008, 0)
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geo.setAttribute('params', new T.Float32BufferAttribute(tex, 3))
  geo.setIndex(idx)
  const mat = new T.ShaderMaterial({
    uniforms: { ...uniforms, glow, velocity, fuel: { value: new T.Color() } },
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec3 params;varying vec3 q;
      uniform float clock,velocity,glow;
      void main(){
        q=params;
        vec3 p=position;
        if(q.z==1.)p.x+=q.x*(.33*sin(clock*53.)+.41*(1.-glow));
        p.z+=velocity*q.x*q.x;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 q;uniform float clock,glow;uniform vec3 fuel;
      void main(){
        float z=abs(q.y),k=q.x;
        float strength=1.-smoothstep(.09,.97,z);
        vec3 color=fuel;
        float v=glow*(1.-k)*strength;
        if(q.z==1.){
          color=mix(fuel,vec3(1.,.938,.51),smoothstep(0.,.56,k));
          v=glow*strength*(1.-smoothstep(.086,.99,k))*(.83+.185*sin(k*28.-clock*118.));
        }else if(q.z==2.)v*=.23;
        gl_FragColor=vec4(color,v);
      }`,
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.renderOrder = 5
  function update(c: Car, enabled: boolean) {
    mat.uniforms.fuel.value.setHex(c.perfect ? 0xffb719 : c.nitroActive ? 0x23efff : 0xb5ff23)
    mesh.visible = c.boost > 0 && enabled
    glow.value = smooth(0, 0.233, c.boost) * smooth(1.624, 1.535, c.boost)
    velocity.value = clamp(-c.side * 0.087, -1, 1)
  }
  return { mesh, update }
}
export function effects(rig: T.Group, npc = false) {
  const traces = residue(npc),
    boost = exhaust()
  rig.add(boost.mesh)
  function update(t: Course, c: Car, height: number, enabled: boolean, trace?: Trace) {
    traces.group.visible = enabled && !!trace && c.v > 0
    if (traces.group.visible) traces.update(t, c, height, trace)
    boost.update(c, enabled && !npc)
  }
  return { style: traces.style, group: traces.group, update, pointHeight: traces.pointHeight }
}
