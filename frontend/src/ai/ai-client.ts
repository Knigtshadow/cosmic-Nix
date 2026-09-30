// AI Engine client — wires frontend to backend ml_engine.py + server.py endpoints
// Phase 11: AI Layer

export interface AIFeature {
  id: string;
  name: string;
  description: string;
  icon: string;
  status: 'ready' | 'running' | 'done' | 'error';
  progress?: number;
}

export interface TranscriptionResult {
  success: boolean;
  transcript?: string;
  segments?: Array<{ start: number; end: number; text: string }>;
  language?: string;
  confidence?: number;
  error?: string;
}

export interface CaptionResult {
  success: boolean;
  captions?: Array<{ start: number; end: number; text: string }>;
  format?: string;
  language?: string;
  error?: string;
}

export interface FaceDetectionResult {
  success: boolean;
  faces?: Array<{ box: [number, number, number, number]; confidence: number; landmarks: unknown[] }>;
  count?: number;
  error?: string;
}

export interface SceneAnalysisResult {
  success: boolean;
  scene?: string;
  confidence?: number;
  objects?: string[];
  dominantColors?: Array<{ color: [number, number, number]; percentage: number }>;
  error?: string;
}

export interface KeyframeResult {
  success: boolean;
  keyframes?: Array<{ time: number; path: string; score: number }>;
  error?: string;
}

export interface AIEnhanceResult {
  success: boolean;
  message?: string;
  output?: string;
  error?: string;
}

class AIEngineClient {
  private baseUrl: string;

  constructor(baseUrl = '') {
    this.baseUrl = baseUrl;
  }

  setBaseUrl(url: string): void {
    this.baseUrl = url;
  }

  private async fetchJson<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const url = this.baseUrl + endpoint;
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    if (!res.ok) {
      throw new Error(`AI endpoint ${endpoint} returned ${res.status}: ${res.statusText}`);
    }
    return res.json() as Promise<T>;
  }

  // ── Feature discovery ──────────────────────────────────────────

  async getAvailableFeatures(): Promise<AIFeature[]> {
    try {
      const data = await this.fetchJson<{ features: unknown[] }>('/api/ai/features');
      return (data.features || []) as AIFeature[];
    } catch {
      // Fallback: return known features from ml_engine metadata
      return [
        { id: 'transcribe', name: 'Transcribe Audio', description: 'Speech-to-text for captions', icon: 'mic', status: 'ready' },
        { id: 'captions', name: 'Generate Captions', description: 'Auto-generate SRT subtitles', icon: 'captions', status: 'ready' },
        { id: 'faces', name: 'Face Detection', description: 'Detect faces in frames', icon: 'user', status: 'ready' },
        { id: 'scene', name: 'Scene Analysis', description: 'Classify scene content', icon: 'image', status: 'ready' },
        { id: 'keyframes', name: 'Extract Keyframes', description: 'Generate thumbnail keyframes', icon: 'image', status: 'ready' },
        { id: 'enhance', name: 'Enhance Audio', description: 'Noise removal & clarity', icon: 'volume-2', status: 'ready' },
      ];
    }
  }

  // ── Transcription ──────────────────────────────────────────────

  async transcribe(audioPath: string, language = 'en'): Promise<TranscriptionResult> {
    return this.fetchJson<TranscriptionResult>('/api/ai/transcribe', {
      method: 'POST',
      body: JSON.stringify({ audio_path: audioPath, language }),
    });
  }

  // ── Captions ───────────────────────────────────────────────────

  async generateCaptions(audioPath: string, duration: number, language = 'en'): Promise<CaptionResult> {
    return this.fetchJson<CaptionResult>('/api/ai/captions', {
      method: 'POST',
      body: JSON.stringify({ audio_path: audioPath, duration, language }),
    });
  }

  // ── Face detection ─────────────────────────────────────────────

  async detectFaces(imagePath: string): Promise<FaceDetectionResult> {
    return this.fetchJson<FaceDetectionResult>('/api/ai/faces', {
      method: 'POST',
      body: JSON.stringify({ image_path: imagePath }),
    });
  }

  // ── Scene analysis ─────────────────────────────────────────────

  async analyzeScene(framePath: string, types?: string[]): Promise<SceneAnalysisResult> {
    return this.fetchJson<SceneAnalysisResult>('/api/ai/analyze', {
      method: 'POST',
      body: JSON.stringify({ frame_path: framePath, analysis_types: types }),
    });
  }

  // ── Keyframes ──────────────────────────────────────────────────

  async extractKeyframes(videoPath: string, count = 10): Promise<KeyframeResult> {
    return this.fetchJson<KeyframeResult>('/api/ai/keyframes', {
      method: 'POST',
      body: JSON.stringify({ video_path: videoPath, num_keyframes: count }),
    });
  }

  // ── Audio enhancement ──────────────────────────────────────────

  async enhanceAudio(audioPath: string, outputPath: string): Promise<AIEnhanceResult> {
    return this.fetchJson<AIEnhanceResult>('/api/ai/enhance', {
      method: 'POST',
      body: JSON.stringify({ audio_path: audioPath, output_path: outputPath }),
    });
  }
}

// Singleton
export const aiClient = new AIEngineClient();
