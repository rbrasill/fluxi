'use client';
import { useEffect, useRef } from 'react';

// A "presença" da Maia na ligação (decisão 296): um círculo de cores que se dobram por dentro, com um granulado fino.
// A borda nunca se mexe. A voz da Maia agita só o interior: as cores correm mais rápido, se dobram mais e ganham luz a
// cada sílaba. Enquanto a pessoa fala, quase tudo fica parado (decisão 86). Desenhada por um shader (WebGL) num canvas;
// sem WebGL, fica o círculo parado do CSS, com as mesmas cores.

export type Niveis = { ia: number; pessoa: number }; // volume de cada lado, de 0 a 1
export type ModoOrbe = 'conectando' | 'conversa' | 'processando';

// As cores da Maia (decisão 96), do rosa ao roxo escuro, e a luz.
const CORES = ['#F472B6', '#FBB6D4', '#DB2777', '#7A1F6E', '#FFE4DA'];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

const VERTICE = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
// R: tamanho em pixels; T: a fase do movimento, que anda mais rápido com a voz; V: o volume da voz, de 0 a 1.
const FRAGMENTO = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 R;
uniform float T, V;
uniform vec3 C[5];
// Ruído simplex 3D (Ashima Arts e Stefan Gustavson, licença MIT).
vec4 pm(vec4 x){return mod(((x*34.)+1.)*x,289.);}
vec4 ti(vec4 r){return 1.79284291400159-.85373472095314*r;}
float sn(vec3 v){const vec2 C=vec2(1./6.,1./3.);vec3 i=floor(v+dot(v,C.yyy)),x0=v-i+dot(i,C.xxx),g=step(x0.yzx,x0.xyz),l=1.-g,i1=min(g,l.zxy),i2=max(g,l.zxy),x1=x0-i1+C.xxx,x2=x0-i2+C.yyy,x3=x0-.5;i=mod(i,289.);
vec4 p=pm(pm(pm(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));vec3 ns=.142857142857*vec3(2.,.5,1.)-vec3(0.,1.,0.);ns=vec3(.285714285714,-.928571428571,.142857142857);
vec4 j=p-49.*floor(p*ns.z*ns.z),x_=floor(j*ns.z),y_=floor(j-7.*x_),x=x_*ns.x+ns.yyyy,y=y_*ns.x+ns.yyyy,h=1.-abs(x)-abs(y),b0=vec4(x.xy,y.xy),b1=vec4(x.zw,y.zw),s0=floor(b0)*2.+1.,s1=floor(b1)*2.+1.,sh=-step(h,vec4(0.)),a0=b0.xzyw+s0.xzyw*sh.xxyy,a1=b1.xzyw+s1.xzyw*sh.zzww;
vec3 p0=vec3(a0.xy,h.x),p1=vec3(a0.zw,h.y),p2=vec3(a1.xy,h.z),p3=vec3(a1.zw,h.w);vec4 n=ti(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));p0*=n.x;p1*=n.y;p2*=n.z;p3*=n.w;
vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m*=m;return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));}
float grao(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  vec2 u=(gl_FragCoord.xy*2.-R)/R.y;
  float d=length(u);
  float borda=1.-smoothstep(1.-3./R.y,1.,d);
  if(borda<=0.){gl_FragColor=vec4(0.);return;}
  // As dobras grandes, e um tremor mais miúdo e mais rápido que só aparece com a voz.
  vec2 p=u*.5;
  vec2 q=vec2(sn(vec3(p*.8,T)),sn(vec3(p*.8+5.2,T+3.)));
  vec2 s=vec2(sn(vec3(u*1.5+7.,T*2.1)),sn(vec3(u*1.5-3.,T*2.1+8.)));
  vec2 r=p+(.34+.46*V)*q+.17*V*s;
  float a=sn(vec3(r*.95+2.,T*.8)),b=sn(vec3(r*.85-4.,T*.7+10.));
  float c=sn(vec3(r.x*1.5+.6*r.y,r.y*.6,T*.9+20.)),e=sn(vec3(r.x*1.3-.5*r.y,r.y*.8,T*.6+30.));
  vec3 k=mix(C[0],C[1],smoothstep(-.7,.7,a));
  k=mix(k,C[2],smoothstep(-.15,.85,b));
  k=mix(k,C[3],smoothstep(.0,.85,c)*(.8+.2*V));
  k=mix(k,C[4],smoothstep(.1,.95,e)*.95);
  // Luz suave de um lado e sombra do outro, para dar volume.
  k+=.1*smoothstep(1.3,0.,length(u-vec2(-.45,.5)))-.05;
  // Cada sílaba acende o centro e solta uma onda de luz para fora, sem tocar na borda.
  k+=V*(.13*smoothstep(1.,0.,d)+.085*sin(d*9.-T*5.)*smoothstep(1.,.55,d));
  k*=1.-.12*smoothstep(.7,1.,d);
  k+=(grao(floor(gl_FragCoord.xy))-.5)*.1;
  gl_FragColor=vec4(clamp(k,0.,1.)*borda,borda);
}`;

function montar(gl: WebGLRenderingContext) {
  const programa = gl.createProgram();
  if (!programa) return null;
  for (const [tipo, fonte] of [[gl.VERTEX_SHADER, VERTICE], [gl.FRAGMENT_SHADER, FRAGMENTO]] as const) {
    const s = gl.createShader(tipo);
    if (!s) return null;
    gl.shaderSource(s, fonte);
    gl.compileShader(s);
    gl.attachShader(programa, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(programa);
  if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.warn('esfera: o desenho não compilou neste navegador', gl.getProgramInfoLog(programa));
    return null;
  }
  gl.useProgram(programa);
  // Um triângulo só, maior que a tela: o shader pinta o círculo.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(programa, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  gl.uniform3fv(gl.getUniformLocation(programa, 'C'), new Float32Array(CORES.flatMap(rgb)));
  return { R: gl.getUniformLocation(programa, 'R'), T: gl.getUniformLocation(programa, 'T'), V: gl.getUniformLocation(programa, 'V') };
}

export function Orbe({ modo, niveis, tamanho = 280 }: { modo: ModoOrbe; niveis?: React.RefObject<Niveis | null>; tamanho?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const modoRef = useRef(modo);
  modoRef.current = modo;

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext('webgl', { alpha: true, premultipliedAlpha: true });
    if (!canvas || !gl) return;
    const lado = Math.round(tamanho * Math.min(2, window.devicePixelRatio || 1));
    canvas.width = lado;
    canvas.height = lado;
    const calma = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0.35 : 1;
    let voz = 0;
    let fase = 7;
    let ultimo = performance.now();
    const t0 = ultimo;
    let raf = 0;
    let u: ReturnType<typeof montar> = null;

    const desenhar = (agora: number) => {
      const dt = Math.min(0.05, (agora - ultimo) / 1000);
      ultimo = agora;
      const t = (agora - t0) / 1000;
      const m = modoRef.current;
      const alvo = m === 'conversa' ? niveis?.current?.ia ?? 0 : m === 'processando' ? 0.28 + 0.18 * Math.sin(t * 2) : 0.12 + 0.1 * Math.sin(t * 3);
      // Sobe quase junto com a sílaba e desce um pouco mais devagar.
      voz += (alvo - voz) * (1 - Math.exp(-dt * (alvo > voz ? 20 : 7)));
      // A fase acumula: a voz acelera o movimento sem dar salto.
      fase += dt * calma * (0.1 + 0.9 * voz);
      gl.viewport(0, 0, lado, lado);
      gl.uniform2f(u!.R, lado, lado);
      gl.uniform1f(u!.T, fase);
      gl.uniform1f(u!.V, voz * calma);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(desenhar);
    };
    const comecar = () => {
      u = montar(gl);
      canvas.dataset.vivo = u ? '1' : '0';
      if (u) raf = requestAnimationFrame(desenhar);
    };
    // O navegador pode tomar a placa de vídeo de volta (aba em segundo plano, celular): espera e desenha de novo.
    const aoPerder = (e: Event) => { e.preventDefault(); cancelAnimationFrame(raf); canvas.dataset.vivo = '0'; };
    canvas.addEventListener('webglcontextlost', aoPerder);
    canvas.addEventListener('webglcontextrestored', comecar);
    comecar();
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', aoPerder);
      canvas.removeEventListener('webglcontextrestored', comecar);
    };
  }, [tamanho, niveis]);

  return <canvas ref={ref} className="orbe" style={{ width: tamanho }} aria-hidden="true" data-modo={modo} />;
}
