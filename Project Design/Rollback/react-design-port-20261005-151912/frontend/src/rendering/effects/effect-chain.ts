import { CompositorLayer, RenderOptions, NodeType } from '../types.ts';

export interface LayerRenderer {
  render(gl: WebGL2RenderingContext, layer: CompositorLayer, viewMatrix: Float32Array, shaderProg: { program: WebGLProgram; uniformLocations: Record<string, WebGLUniformLocation | null>; attribLocations: { a_position: number; a_texCoord: number } }, quadVAO: WebGLVertexArrayObject): void;
}

const BASE_GLSL_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
out vec4 outColor;

void main() {
  outColor = vec4(u_color.rgb, u_color.a * u_opacity);
}
`;

export function createEffectChainRenderer(effectNames: string[]): LayerRenderer {
  return {
    render: (gl, layer, viewMatrix, shaderProg, quadVAO) => {
      // Simple passthrough — effect chain applied at compositor level
      gl.useProgram(shaderProg.program);

      const u_matrix = shaderProg.uniformLocations['u_matrix'];
      const u_color = shaderProg.uniformLocations['u_color'];
      const u_opacity = shaderProg.uniformLocations['u_opacity'];

      gl.uniformMatrix3fv(u_matrix, false, viewMatrix);

      const color = layer.texture
        ? [layer.texture.data[0] / 255, layer.texture.data[1] / 255, layer.texture.data[2] / 255, 1.0]
        : [1.0, 1.0, 1.0, 1.0];

      gl.uniform4f(u_color, color[0], color[1], color[2], color[3]);
      gl.uniform1f(u_opacity, layer.opacity);

      gl.bindVertexArray(quadVAO);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);
    },
  };
}

export function renderLayerToTexture(
  gl: WebGL2RenderingContext,
  layer: CompositorLayer,
  width: number,
  height: number,
): { texture: WebGLTexture; width: number; height: number } | null {
  if (width <= 0 || height <= 0) return null;

  const texture = gl.createTexture();
  if (!texture) return null;

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  let pixelData: Uint8Array | null = null;

  if (layer.texture && layer.texture.data) {
    pixelData = layer.texture.data;
  } else {
    const color = layerColor(layer.type);
    pixelData = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      pixelData[i * 4] = Math.round(color[0] * 255);
      pixelData[i * 4 + 1] = Math.round(color[1] * 255);
      pixelData[i * 4 + 2] = Math.round(color[2] * 255);
      pixelData[i * 4 + 3] = 255;
    }
  }

  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixelData);

  return { texture, width, height };
}

function layerColor(type: string): [number, number, number] {
  switch (type) {
    case 'media': return [0.039, 0.518, 1.0];
    case 'text': return [1.0, 0.624, 0.11];
    case 'fx': return [0.749, 0.353, 0.949];
    case 'color': return [1.0, 0.216, 0.373];
    case '3d': return [0.196, 0.678, 0.902];
    case 'null': return [0.557, 0.557, 0.576];
    case 'audio': return [0.157, 0.737, 0.306];
    case 'solid': return [0.898, 0.898, 0.918];
    case 'transition': return [1.0, 0.839, 0.039];
    default: return [0.5, 0.5, 0.5];
  }
}
