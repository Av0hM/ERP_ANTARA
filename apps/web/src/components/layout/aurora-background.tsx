"use client";

import { useEffect, useRef } from "react";

// One distinct colour per view: dashboard context ids and subsystem slugs.
const HUES: Record<string, number> = {
  global: 150,
  managed: 95,
  personal: 315,
  adcs: 185,
  payload: 270,
  "ground-comms": 350,
  sdm: 40,
  "main-satellite": 220,
  "obc-software": 15,
};

function hueFor(view: string) {
  return (
    HUES[view] ??
    [...view].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 7)
  );
}

const VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
const FRAGMENT = `precision mediump float;uniform vec2 r,m;uniform float t,h,sc;
float H(vec2 p){return fract(sin(dot(p,vec2(12.99,78.23)))*43758.55);}
float N(vec2 p){vec2 i=floor(p),q=fract(p);q=q*q*(3.-2.*q);return mix(mix(H(i),H(i+vec2(1,0)),q.x),mix(H(i+vec2(0,1)),H(i+1.),q.x),q.y);}
float F(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*N(p);p*=2.03;a*=.5;}return v;}
vec3 rgb(float x){return clamp(abs(mod(x/60.+vec3(0,4,2),6.)-3.)-1.,0.,1.);}
void main(){vec2 u=gl_FragCoord.xy/r;float as=r.x/r.y;vec2 p=vec2(u.x*as,u.y),mm=vec2(m.x*as,m.y);
float near=exp(-dot(p-mm,p-mm)*14.);p+=(p-mm)*near*.35;
vec3 col=vec3(.025,.035,.043);
float area=exp(-length((u-vec2(.88,.92))*vec2(1.3,1.6))*2.1);
for(int i=0;i<3;i++){float k=float(i);float base=.62+k*.11+(F(vec2(p.x*1.6+k*4.+t*.05,t*.04))-.5)*.55-(p.x/as-.7)*.25;float d=p.y-base;
float curtain=smoothstep(-.035,.02,d)*exp(-d*5.5);float rays=.3+1.6*pow(F(vec2(p.x*16.+F(vec2(p.x*2.,t*.12))*6.+k*9.,t*.18)),2.);
col+=mix(rgb(h+k*22.),rgb(h+45.),clamp(d*2.4,0.,1.))*curtain*rays*area*(1.5-sc*.6);}
col+=rgb(h)*(area*area*.18+near*.12*area);
col+=step(.998,H(floor(gl_FragCoord.xy/2.)))*(.35+.3*sin(t*2.+H(gl_FragCoord.xy)*6.));
gl_FragColor=vec4(col,1.);}`;

/** Decorative backdrop for the signed-in shell. Also switches on the aurora theme. */
export function AuroraBackground({ view }: { view: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const goal = useRef(hueFor(view));

  useEffect(() => {
    goal.current = hueFor(view);
    document.documentElement.style.setProperty("--h", String(goal.current));
  }, [view]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-aurora", "");
    const cleanupTheme = () => root.removeAttribute("data-aurora");

    const canvas = canvasRef.current;
    const gl = canvas?.getContext("webgl");
    if (!canvas || !gl) return cleanupTheme;

    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return cleanupTheme;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "a");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const uR = uniform("r"), uM = uniform("m"), uT = uniform("t"), uH = uniform("h"), uS = uniform("sc");

    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let x = 0.85, y = 0.8, targetX = x, targetY = y, hue = goal.current, frame = 0, last = 0;
    const move = (event: PointerEvent) => {
      targetX = event.clientX / window.innerWidth;
      targetY = 1 - event.clientY / window.innerHeight;
    };
    window.addEventListener("pointermove", move);

    const draw = (ms: number) => {
      frame = requestAnimationFrame(draw);
      if (ms - last < 33) return; // 30 fps is enough for a slow backdrop
      last = ms;
      const width = Math.floor(window.innerWidth * 0.5);
      const height = Math.floor(window.innerHeight * 0.5);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      if (!still.matches) {
        x += (targetX - x) * 0.12;
        y += (targetY - y) * 0.12;
      }
      hue += (((goal.current - hue + 540) % 360) - 180) * 0.1;
      gl.uniform2f(uR, width, height);
      gl.uniform2f(uM, x, y);
      gl.uniform1f(uT, still.matches ? 9 : ms / 1000);
      gl.uniform1f(uH, hue);
      gl.uniform1f(uS, Math.min(1, window.scrollY / 700));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      cleanupTheme();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 h-full w-full"
    />
  );
}
