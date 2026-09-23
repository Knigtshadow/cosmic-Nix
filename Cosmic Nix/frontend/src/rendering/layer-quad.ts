export interface QuadGeometry {
  vao: WebGLVertexArrayObject;
  indexCount: number;
}

export function createQuadGeometry(gl: WebGL2RenderingContext): QuadGeometry {
  const positions = new Float32Array([
    -0.5, -0.5,
     0.5, -0.5,
     0.5,  0.5,
    -0.5,  0.5,
  ]);

  const texCoords = new Float32Array([
    0.0, 1.0,
    1.0, 1.0,
    1.0, 0.0,
    0.0, 0.0,
  ]);

  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);

  const posBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

  const texBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, texBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, texCoords, gl.STATIC_DRAW);

  const indexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, texBuffer);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);

  gl.bindVertexArray(null);

  return { vao, indexCount: indices.length };
}

export function createIdentityMatrix(): Float32Array {
  const m = new Float32Array(9);
  m[0] = 1; m[1] = 0; m[2] = 0;
  m[3] = 0; m[4] = 1; m[5] = 0;
  m[6] = 0; m[7] = 0; m[8] = 1;
  return m;
}

export function createTranslationMatrix(tx: number, ty: number): Float32Array {
  const m = createIdentityMatrix();
  m[6] = tx;
  m[7] = ty;
  return m;
}

export function createScaleMatrix(sx: number, sy: number): Float32Array {
  const m = createIdentityMatrix();
  m[0] = sx;
  m[4] = sy;
  return m;
}

export function createRotationMatrix(angle: number): Float32Array {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const m = createIdentityMatrix();
  m[0] = c; m[1] = -s;
  m[3] = s; m[4] = c;
  return m;
}

export function multiplyMat3(a: Float32Array, b: Float32Array): Float32Array {
  const r = new Float32Array(9);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      r[col * 3 + row] =
        a[row * 3 + 0] * b[col * 3 + 0] +
        a[row * 3 + 1] * b[col * 3 + 1] +
        a[row * 3 + 2] * b[col * 3 + 2];
    }
  }
  return r;
}

export function createViewMatrix(panX: number, panY: number, zoom: number, canvasW: number, canvasH: number): Float32Array {
  // Center the view so (0,0) is at canvas center
  const tx = canvasW / 2 - panX * zoom;
  const ty = canvasH / 2 - panY * zoom;
  let m = createTranslationMatrix(tx, ty);
  m = multiplyMat3(m, createScaleMatrix(zoom, zoom));
  return m;
}
