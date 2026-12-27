/* Hero: input points -> edge layout -> low-poly mesh, one face at a time.
   Plain WebGL2, no dependencies. Geometry comes from static/data/hero.js. */
(function () {
  'use strict';
  var cv = document.getElementById('forge'), H = window.HERO;
  if (!cv || !H) return;
  var gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) { document.documentElement.classList.add('no-webgl'); return; }

  function bytes(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  var V = new Int16Array(bytes(H.v).buffer), F = new Uint16Array(bytes(H.f).buffer);
  var P = new Int16Array(bytes(H.p).buffer), C = bytes(H.c), Q = 1 / 32767;

  /* Un-indexed triangles: position, flat normal, corner id, sweep coordinate (shared by the face). */
  var n = F.length, tri = new Float32Array(n * 8), seed = 7;
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  for (var i = 0; i < n; i += 3) {
    var p = [0, 1, 2].map(function (k) { var j = F[i + k] * 3; return [V[j] * Q, V[j + 1] * Q, V[j + 2] * Q]; });
    var a = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], b = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    var N = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], L = Math.hypot(N[0], N[1], N[2]) || 1;
    var s = (p[0][2] + p[1][2] + p[2][2]) / 3 + (rnd() - 0.5) * 0.16;
    for (var k = 0; k < 3; k++) tri.set([p[k][0], p[k][1], p[k][2], N[0] / L, N[1] / L, N[2] / L, k, s], (i + k) * 8);
  }

  function prog(vs, fs) {
    var o = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (x) {
      var h = gl.createShader(x[0]); gl.shaderSource(h, '#version 300 es\nprecision highp float;\n' + x[1]); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
      gl.attachShader(o, h);
    });
    gl.linkProgram(o);
    var u = {}, c = gl.getProgramParameter(o, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < c; i++) { var nm = gl.getActiveUniform(o, i).name; u[nm] = gl.getUniformLocation(o, nm); }
    return { p: o, u: u };
  }

  var mesh = prog(
    'layout(location=0) in vec3 P;layout(location=1) in vec3 N;layout(location=2) in float K;layout(location=3) in float S;' +
    'uniform mat4 M;uniform mat3 R;out vec3 b;out vec3 nv;flat out float s;' +
    'void main(){b=vec3(K==0.,K==1.,K==2.);nv=R*N;s=S;gl_Position=M*vec4(P,1.);}',
    'in vec3 b;in vec3 nv;flat in float s;out vec4 o;uniform float wire,solid,lw;uniform int pass;' +
    'vec3 ramp(float h){return mix(mix(vec3(.86,.30,.05),vec3(1.,.62,.22),smoothstep(0.,.6,h)),vec3(1.,.96,.86),smoothstep(.6,1.,h));}' +
    'void main(){vec3 d=b/fwidth(b);float e=1.-smoothstep(lw-.5,lw+.7,min(d.x,min(d.y,d.z)));' +
    ' if(pass==0){if(s>solid)discard;vec3 n=normalize(nv);if(!gl_FrontFacing)n=-n;' +
    '  float key=max(dot(n,normalize(vec3(-.45,.75,.6))),0.),rim=pow(1.-abs(n.z),2.5),fill=max(dot(n,normalize(vec3(.8,.1,.35))),0.);' +
    '  vec3 g=vec3(.93,.83,.58)*(.24+.90*key+.24*fill)+vec3(.55,.62,.72)*rim*.20;if(!gl_FrontFacing)g*=.28;' +
    '  g=mix(g,g*.30,e*.85);float h=smoothstep(solid-.42,solid,s);h*=step(solid,1.15);' +
    '  o=vec4(mix(g,ramp(h)*(.55+.6*key)+e*.25*h,h),1.);}' +
    ' else{if(s<=solid||s>wire)discard;float h=smoothstep(wire-.30,wire,s)*step(wire,1.15);' +
    '  float a=e*(gl_FrontFacing?.78:.20)*(1.+h);if(a<.01)discard;vec3 c=mix(vec3(.86,.89,.93),vec3(1.,.80,.50),h);a=min(a,1.);o=vec4(c*a,a);}}');

  var pts = prog(
    'layout(location=0) in vec3 P;layout(location=1) in vec3 C;uniform mat4 M;uniform float wire,solid,sz,show;out vec4 c;' +
    'void main(){gl_Position=M*vec4(P,1.);float a=show*(P.z>solid-.05?1.:0.)*mix(1.,.30,smoothstep(wire+.05,wire-.25,P.z));' +
    'gl_PointSize=sz/gl_Position.w;c=vec4(C*a,a);}',
    'in vec4 c;out vec4 o;void main(){if(c.a<.02||length(gl_PointCoord-.5)>.5)discard;o=c;}');

  function vao(list) {
    var v = gl.createVertexArray(); gl.bindVertexArray(v);
    list.forEach(function (x) { gl.bindBuffer(gl.ARRAY_BUFFER, x.b); gl.enableVertexAttribArray(x.i); gl.vertexAttribPointer(x.i, x.n, x.t, x.z, x.s, x.o); });
    return v;
  }
  function buf(d) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; }
  var tb = buf(tri), f = gl.FLOAT;
  var vMesh = vao([{ b: tb, i: 0, n: 3, t: f, s: 32, o: 0 }, { b: tb, i: 1, n: 3, t: f, s: 32, o: 12 }, { b: tb, i: 2, n: 1, t: f, s: 32, o: 24 }, { b: tb, i: 3, n: 1, t: f, s: 32, o: 28 }]);
  var vPts = vao([{ b: buf(P), i: 0, n: 3, t: gl.SHORT, z: true, s: 0, o: 0 }, { b: buf(C), i: 1, n: 3, t: gl.UNSIGNED_BYTE, z: true, s: 0, o: 0 }]);

  /* Stages. wire/solid are the positions of the two fronts along the body axis. */
  var LO = -1.15, HI = 1.25, stage = 0, auto = true, dwell = [1.5, 1.4, 8], wait = 0;
  var wire = LO, solid = LO, show = 0, btns = [].slice.call(document.querySelectorAll('[data-stage]'));
  function setStage(k) { stage = k; wait = 0; btns.forEach(function (b, i) { b.setAttribute('aria-pressed', i === k); }); }
  btns.forEach(function (b, i) { b.addEventListener('click', function () { auto = false; setStage(i); kick(); }); });
  function toward(v, t, d) { return v < t ? Math.min(t, v + d) : Math.max(t, v - d * 2.5); }

  var yaw = -0.95, pitch = 0.16, vy = 0, drag = null;
  cv.addEventListener('pointerdown', function (e) { drag = [e.clientX, e.clientY]; vy = 0; cv.setPointerCapture(e.pointerId); cv.classList.add('is-drag'); });
  cv.addEventListener('pointermove', function (e) {
    if (!drag) return;
    vy = (e.clientX - drag[0]) * 0.007; yaw += vy; pitch = Math.max(-0.7, Math.min(1.1, pitch + (e.clientY - drag[1]) * 0.005));
    drag = [e.clientX, e.clientY]; kick();
  });
  ['pointerup', 'pointercancel'].forEach(function (t) { cv.addEventListener(t, function () { drag = null; cv.classList.remove('is-drag'); }); });

  function draw() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    var wide = cv.clientWidth > 900, asp = w / h, fov = 2.9, dist = 4.3;
    var fit = wide ? Math.min(1.08, asp * 0.60) : Math.min(1.25, asp * 1.18), ox = wide ? 0.44 : 0, oy = wide ? 0.06 : 0;
    var cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch);
    var R = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];           /* column-major Rx*Ry */
    var g = fov * fit, zn = 1, zf = 10, A = -(zf + zn) / (zf - zn), B = -2 * zf * zn / (zf - zn), M = new Float32Array(16);
    for (var c = 0; c < 3; c++) {
      var x = R[c * 3], y = R[c * 3 + 1], z = R[c * 3 + 2];
      M[c * 4] = g / asp * x - ox * z; M[c * 4 + 1] = g * y - oy * z; M[c * 4 + 2] = A * z; M[c * 4 + 3] = -z;
    }
    M[12] = ox * dist; M[13] = oy * dist; M[14] = -A * dist + B; M[15] = dist;

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.useProgram(mesh.p); gl.bindVertexArray(vMesh);
    gl.uniformMatrix4fv(mesh.u.M, false, M); gl.uniformMatrix3fv(mesh.u.R, false, R);
    gl.uniform1f(mesh.u.wire, wire); gl.uniform1f(mesh.u.solid, solid); gl.uniform1f(mesh.u.lw, 0.55 * dpr);
    if (solid > LO) { gl.uniform1i(mesh.u.pass, 0); gl.drawArrays(gl.TRIANGLES, 0, n); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    if (solid < HI) {
      gl.useProgram(pts.p); gl.bindVertexArray(vPts); gl.uniformMatrix4fv(pts.u.M, false, M);
      gl.uniform1f(pts.u.wire, wire); gl.uniform1f(pts.u.solid, solid); gl.uniform1f(pts.u.show, show); gl.uniform1f(pts.u.sz, h * 0.0165 * fit);
      gl.drawArrays(gl.POINTS, 0, P.length / 3);
      gl.useProgram(mesh.p); gl.bindVertexArray(vMesh); gl.uniform1i(mesh.u.pass, 1); gl.drawArrays(gl.TRIANGLES, 0, n);
    }
  }

  var visible = true, last = 0, raf = 0;
  function paused() { return document.documentElement.classList.contains('is-paused'); }
  function frame(t) {
    raf = 0;
    var dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
    var tw = stage > 0 ? HI : LO, ts = stage > 1 ? HI : LO, still = paused();
    show = Math.min(1, show + dt * 1.2);
    wire = toward(wire, tw, dt * 1.05); solid = toward(solid, ts, dt * 0.85);
    var settled = wire === tw && solid === ts && show === 1;
    if (settled && auto && !still) { wait += dt; if (wait > dwell[stage]) setStage((stage + 1) % 3); }
    if (!drag) { yaw += vy; vy *= 0.94; if (!still) yaw += dt * 0.22; }
    draw();
    if (visible && !document.hidden && (!still || !settled || drag || Math.abs(vy) > 1e-4)) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  new IntersectionObserver(function (e) { visible = e[0].isIntersecting; kick(); }).observe(cv);
  document.addEventListener('visibilitychange', kick);
  window.addEventListener('resize', kick);

  if (paused()) { wire = solid = HI; show = 1; auto = false; setStage(2); } else setStage(0);
  kick();
})();
