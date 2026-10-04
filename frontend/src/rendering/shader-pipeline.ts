const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
in vec2 a_texCoord;
uniform mat3 u_matrix;
out vec2 v_texCoord;

void main() {
  vec3 pos = u_matrix * vec3(a_position, 1.0);
  gl_Position = vec4(pos, 1.0);
  v_texCoord = a_texCoord;
}
`;

const FRAGMENT_SHADER_BASE = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
out vec4 outColor;

void main() {
  outColor = vec4(u_color.rgb, u_color.a * u_opacity);
}
`;

const EFFECT_SHADERS: Record<string, { vertex: string; fragment: string }> = {
  blur: {
    vertex: VERTEX_SHADER,
    fragment: `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
uniform float u_blurSize;
out vec4 outColor;

void main() {
  vec3 col = u_color.rgb;
  float blur = u_blurSize;
  vec4 accum = vec4(0.0);
  float total = 0.0;
  for (float x = -2.0; x <= 2.0; x += 1.0) {
    for (float y = -2.0; y <= 2.0; y += 1.0) {
      float w = exp(-(x*x + y*y) / (2.0 * blur * blur));
      accum += vec4(col, u_color.a * u_opacity) * w;
      total += w;
    }
  }
  outColor = accum / total;
}
`,
  },
  colorGrade: {
    vertex: VERTEX_SHADER,
    fragment: `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
uniform vec3 u_lift;
uniform vec3 u_gamma;
uniform vec3 u_gain;
out vec4 outColor;

void main() {
  vec3 col = u_color.rgb;
  // Lift/Gamma/Gain color correction
  col = (col + u_lift) * u_gain;
  col = pow(col, vec3(1.0) / u_gamma);
  col = clamp(col, 0.0, 1.0);
  outColor = vec4(col, u_color.a * u_opacity);
}
`,
  },
  glow: {
    vertex: VERTEX_SHADER,
    fragment: `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
uniform float u_glowIntensity;
out vec4 outColor;

void main() {
  vec3 col = u_color.rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float glow = lum * u_glowIntensity;
  vec3 glowColor = col * glow * 0.5;
  outColor = vec4(col + glowColor, u_color.a * u_opacity);
}
`,
  },
  desaturate: {
    vertex: VERTEX_SHADER,
    fragment: `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
uniform float u_amount;
out vec4 outColor;

void main() {
  vec3 col = u_color.rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(lum), u_amount);
  outColor = vec4(col, u_color.a * u_opacity);
}
`,
  },
  sepia: {
    vertex: VERTEX_SHADER,
    fragment: `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
out vec4 outColor;

void main() {
  vec3 col = u_color.rgb;
  float r = dot(col, vec3(0.393, 0.769, 0.189));
  float g = dot(col, vec3(0.349, 0.686, 0.168));
  float b = dot(col, vec3(0.272, 0.534, 0.131));
  outColor = vec4(r, g, b, u_color.a * u_opacity);
}
`,
  },
  invert: {
    vertex: VERTEX_SHADER,
    fragment: `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
out vec4 outColor;

void main() {
  outColor = vec4(1.0 - u_color.rgb, u_color.a * u_opacity);
}
`,
  },
  vignette: {
    vertex: VERTEX_SHADER,
    fragment: `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
uniform float u_strength;
out vec4 outColor;

void main() {
  vec2 center = v_texCoord - 0.5;
  float dist = length(center);
  float vignette = 1.0 - dist * u_strength * 2.0;
  vignette = clamp(vignette, 0.0, 1.0);
  outColor = vec4(u_color.rgb * vignette, u_color.a * u_opacity);
}
`,
  },
};

export function compileShader(gl: WebGL2RenderingContext, source: string, type: number): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('Shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function createProgram(
  gl: WebGL2RenderingContext,
  vertexSrc: string,
  fragmentSrc: string,
): WebGLProgram | null {
  const vs = compileShader(gl, vertexSrc, gl.VERTEX_SHADER);
  const fs = compileShader(gl, fragmentSrc, gl.FRAGMENT_SHADER);
  if (!vs || !fs) return null;

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Program link error:', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }

  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return program;
}

export interface ShaderProgram {
  program: WebGLProgram;
  uniformLocations: Record<string, WebGLUniformLocation | null>;
  attribLocations: { a_position: number; a_texCoord: number };
}

export function buildShaderProgram(gl: WebGL2RenderingContext, effectName: string): ShaderProgram | null {
  const shaders = EFFECT_SHADERS[effectName] || EFFECT_SHADERS.blur;
  const program = createProgram(gl, shaders.vertex, shaders.fragment);
  if (!program) return null;

  const uniformNames = ['u_matrix', 'u_color', 'u_opacity', 'u_resolution'];
  const extraUniforms: Record<string, string> = {
    blur: 'u_blurSize',
    colorGrade: 'u_lift,u_gamma,u_gain',
    glow: 'u_glowIntensity',
    desaturate: 'u_amount',
    vignette: 'u_strength',
  };

  const allUniforms = ['u_matrix', 'u_color', 'u_opacity'];
  if (extraUniforms[effectName]) {
    extraUniforms[effectName].split(',').forEach((u) => allUniforms.push(u.trim()));
  }

  const uniformLocations: Record<string, WebGLUniformLocation | null> = {};
  allUniforms.forEach((name) => {
    uniformLocations[name] = gl.getUniformLocation(program, name);
  });

  const a_position = gl.getAttribLocation(program, 'a_position');
  const a_texCoord = gl.getAttribLocation(program, 'a_texCoord');

  return { program, uniformLocations, attribLocations: { a_position, a_texCoord } };
}

export function getNodeColor(type: string): [number, number, number] {
  switch (type) {
    case 'media': return [0.039, 0.518, 1.0];     // #0A84FF
    case 'text': return [1.0, 0.624, 0.110];      // #FF9F1C
    case 'fx': return [0.749, 0.353, 0.949];      // #BF5AF2
    case 'color': return [1.0, 0.216, 0.373];     // #FF375F
    case '3d': return [0.196, 0.678, 0.902];      // #32ADE6
    case 'null': return [0.557, 0.557, 0.576];    // #8E8E93
    case 'audio': return [0.157, 0.737, 0.306];   // #28BC4E
    case 'solid': return [0.898, 0.898, 0.918];   // #E5E5EA
    case 'transition': return [1.0, 0.839, 0.039]; // #FFD60A
    default: return [1.0, 1.0, 1.0];
  }
}
