
/* Z-Buffer Visualisierung: Tiefenwerte der Fragmente als Graustufen */


var app = (function () {

  var canvas, gl, prog;

  var models = [];

  var linear = true;

  var camera = {
    eye : [0, -9, 3.5],
    center : [0, 0, 0],
    up : [0, 0, 1],
    yaw : Math.PI / 2,
    pitch : -0.25,
    aspect : 1,
    fovy : 60 * Math.PI / 180,
    near : 1,
    far : 16,
    vMatrix : mat4.create(),
    pMatrix : mat4.create()
  };

  var START = {
    eye : camera.eye.slice(),
    yaw : camera.yaw,
    pitch : camera.pitch
  };

  var LIMITS = {
    deltaMove : 0.25,
    deltaRotate : Math.PI / 60,
    pitchMax : 80 * Math.PI / 180,
    nearMin : 0.05, nearMax : 4,
    farMax : 60, deltaFar : 2
  };

  function start() {
    try {
      init();
      render();
    } catch (error) {
      showFatal('Die Anwendung konnte nicht gestartet werden: ' + error.message);
      console.error(error);
    }
  }

  function init() {
    initWebGL();
    initShaderProgram();
    initUniforms();
    initModels();
    initPipeline();
    initEventHandler();
  }

  function initWebGL() {
    canvas = document.getElementById('canvas');
    gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) {
      throw new Error('WebGL wird nicht unterstützt.');
    }
  }

  function initShaderProgram() {
    var vs = initShader(gl.VERTEX_SHADER, 'vertexshader');
    var fs = initShader(gl.FRAGMENT_SHADER, 'fragmentshader');

    prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'aPosition');
    gl.linkProgram(prog);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('Shader-Programm: ' + gl.getProgramInfoLog(prog));
    }
    gl.useProgram(prog);
  }

  function initShader(shaderType, sourceTagId) {
    var shader = gl.createShader(shaderType);
    var source = document.getElementById(sourceTagId).text;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(sourceTagId + ': ' + gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  function initUniforms() {
    prog.pMatrixUniform = gl.getUniformLocation(prog, 'uPMatrix');
    prog.mvMatrixUniform = gl.getUniformLocation(prog, 'uMVMatrix');
    prog.nearUniform = gl.getUniformLocation(prog, 'uNear');
    prog.farUniform = gl.getUniformLocation(prog, 'uFar');
    prog.linearUniform = gl.getUniformLocation(prog, 'uLinear');
  }

  // Z zeigt nach oben, der Boden liegt in der XY-Ebene
  function initModels() {
    createModel('plane', [0, 0, 0], [Math.PI / 2, 0, 0], [1, 1, 1]);
    createModel('sphere', [-1.6, -2.2, 1.1], [0, 0, 0], [1.1, 1.1, 1.1]);
    createModel('cylinder', [0.6, 0.8, 0], [0, 0, 0], [0.8, 0.8, 3.2]);
    createModel('torus', [0.6, 0.8, 1.9], [0.35, 0, 0], [3, 3, 3]);
    createModel('sphere', [2.6, 4.2, 1.6], [0, 0, 0], [1.6, 1.6, 1.6]);
  }

  function createModel(geometryname, translate, rotate, scale) {
    var model = {};
    initDataAndBuffers(model, geometryname);
    initTransformations(model, translate, rotate, scale);

    models.push(model);
    return model;
  }

  function initTransformations(model, translate, rotate, scale) {
    model.translate = translate;
    model.rotate = rotate;
    model.scale = scale;

    model.mMatrix = mat4.create();
    model.mvMatrix = mat4.create();
  }

  function initDataAndBuffers(model, geometryname) {
    window[geometryname]['createVertexData'].apply(model);

    model.vboPos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, model.vboPos);
    gl.bufferData(gl.ARRAY_BUFFER, model.vertices, gl.STATIC_DRAW);
    prog.positionAttrib = gl.getAttribLocation(prog, 'aPosition');
    gl.enableVertexAttribArray(prog.positionAttrib);

    model.iboTris = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, model.iboTris);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.indicesTris, gl.STATIC_DRAW);
    model.iboTris.numberOfElements = model.indicesTris.length;

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  }

  function initPipeline() {
    // Hintergrund weiß, entspricht dem Tiefenwert 1.0 an der Far-Plane
    gl.clearColor(1, 1, 1, 1);

    gl.frontFace(gl.CCW);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    resizeCanvas();
  }

  function initEventHandler() {
    window.onkeydown = function (evt) {
      if (evt.ctrlKey || evt.altKey || evt.metaKey) {
        return;
      }
      var handled = true;

      switch (evt.key) {
        case 'w':
        case 'W':
          bewegen(1, 0);
          break;
        case 's':
        case 'S':
          bewegen(-1, 0);
          break;
        case 'a':
        case 'A':
          bewegen(0, 1);
          break;
        case 'd':
        case 'D':
          bewegen(0, -1);
          break;
        case 'ArrowLeft':
          drehen(1, 0);
          break;
        case 'ArrowRight':
          drehen(-1, 0);
          break;
        case 'ArrowUp':
          drehen(0, 1);
          break;
        case 'ArrowDown':
          drehen(0, -1);
          break;
        case 'r':
        case 'R':
          resetView();
          break;
        default:
          handled = false;
      }

      if (handled) {
        evt.preventDefault();
      }
    };

    var resize = function () {
      resizeCanvas();
      render();
    };
    window.addEventListener('resize', resize);
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(resize).observe(canvas);
    }
  }

  // vor: Blickrichtung in der XY-Ebene, seitlich: senkrecht dazu
  function bewegen(vor, seitlich) {
    var c = Math.cos(camera.yaw), s = Math.sin(camera.yaw);
    camera.eye[0] += LIMITS.deltaMove * (vor * c - seitlich * s);
    camera.eye[1] += LIMITS.deltaMove * (vor * s + seitlich * c);
    render();
  }

  function drehen(dirYaw, dirPitch) {
    camera.yaw += dirYaw * LIMITS.deltaRotate;
    camera.pitch = clamp(camera.pitch + dirPitch * LIMITS.deltaRotate,
      -LIMITS.pitchMax, LIMITS.pitchMax);
    render();
  }

  // Near-Plane mit dynamischer Schrittweite halbieren bzw. verdoppeln
  function nearPlane(dir) {
    var near = dir > 0 ? camera.near * 2 : camera.near / 2;
    camera.near = clamp(near, LIMITS.nearMin, Math.min(LIMITS.nearMax, camera.far / 2));
    render();
  }

  function farPlane(dir) {
    camera.far = clamp(camera.far + dir * LIMITS.deltaFar, camera.near * 2, LIMITS.farMax);
    render();
  }

  function setLinear(an) {
    linear = an;
    render();
  }

  function resetView() {
    camera.eye = START.eye.slice();
    camera.yaw = START.yaw;
    camera.pitch = START.pitch;
    render();
  }

  function calculateCameraCenter() {
    var cp = Math.cos(camera.pitch);
    camera.center[0] = camera.eye[0] + cp * Math.cos(camera.yaw);
    camera.center[1] = camera.eye[1] + cp * Math.sin(camera.yaw);
    camera.center[2] = camera.eye[2] + Math.sin(camera.pitch);
  }

  function setProjection() {
    mat4.perspective(camera.pMatrix, camera.fovy, camera.aspect, camera.near, camera.far);
    gl.uniformMatrix4fv(prog.pMatrixUniform, false, camera.pMatrix);

    gl.uniform1f(prog.nearUniform, camera.near);
    gl.uniform1f(prog.farUniform, camera.far);
    gl.uniform1i(prog.linearUniform, linear ? 1 : 0);
  }

  function render() {
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    setProjection();
    calculateCameraCenter();
    mat4.lookAt(camera.vMatrix, camera.eye, camera.center, camera.up);

    for (var i = 0; i < models.length; i++) {
      updateTransformations(models[i]);
      gl.uniformMatrix4fv(prog.mvMatrixUniform, false, models[i].mvMatrix);
      draw(models[i]);
    }

    updateControls();
    infosAktualisieren();
  }

  function updateTransformations(model) {
    var mMatrix = model.mMatrix;
    var mvMatrix = model.mvMatrix;

    mat4.identity(mMatrix);
    mat4.identity(mvMatrix);

    mat4.translate(mMatrix, mMatrix, model.translate);
    mat4.rotateX(mMatrix, mMatrix, model.rotate[0]);
    mat4.rotateY(mMatrix, mMatrix, model.rotate[1]);
    mat4.rotateZ(mMatrix, mMatrix, model.rotate[2]);
    mat4.scale(mMatrix, mMatrix, model.scale);

    mat4.multiply(mvMatrix, camera.vMatrix, mMatrix);
  }

  function draw(model) {
    gl.bindBuffer(gl.ARRAY_BUFFER, model.vboPos);
    gl.vertexAttribPointer(prog.positionAttrib, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, model.iboTris);
    gl.drawElements(gl.TRIANGLES, model.iboTris.numberOfElements, gl.UNSIGNED_SHORT, 0);
  }

  function resizeCanvas() {
    var scale = Math.min(2, window.devicePixelRatio || 1);
    var width = Math.max(1, Math.round(canvas.clientWidth * scale));
    var height = Math.max(1, Math.round(canvas.clientHeight * scale));

    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    camera.aspect = canvas.width / canvas.height;
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function updateControls() {
    knopfSetzen('btnLinear', linear);
    knopfSetzen('btnDirekt', !linear);
  }

  function knopfSetzen(id, an) {
    var knopf = document.getElementById(id);
    if (!knopf) return;
    knopf.style.background = an ? '#2b6cb0' : '#4a5568';
    knopf.style.color = an ? '#ffffff' : '#dbe4ee';
  }

  function infosAktualisieren() {
    var html = '<b>Near / Far:</b> ' + camera.near.toFixed(2) + ' / ' + camera.far.toFixed(0) + '<br>'
             + '<b>Kamera:</b> (' + camera.eye[0].toFixed(2) + ', ' + camera.eye[1].toFixed(2)
             + ', ' + camera.eye[2].toFixed(2) + ')';

    document.getElementById('werte').innerHTML = html;
  }

  function showFatal(text) {
    var box = document.getElementById('webgl-error');
    if (!box) return;
    box.textContent = text;
    box.hidden = false;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }


  return {
    start : start,
    bewegen : bewegen,
    drehen : drehen,
    nearPlane : nearPlane,
    farPlane : farPlane,
    setLinear : setLinear,
    resetView : resetView
  };

}());
