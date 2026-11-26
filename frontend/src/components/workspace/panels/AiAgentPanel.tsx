import React, { useEffect, useRef, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { PhysicsSimulationEngine } from '@/engine/PhysicsSimulationEngine';
import HorizontalBarrelWheelPicker from '../ui/HorizontalBarrelWheelPicker';

type AgentMode = 'hybrid' | 'local' | 'cloud';
type CloudProviderId = 'nous' | 'gemini' | 'openai' | 'anthropic' | 'openrouter';

interface ProviderInfo {
  id: string;
  kind: 'local' | 'cloud';
  name: string;
  available: boolean;
  model: string;
  detail: string;
}

interface NousModelInfo {
  id: string;
  name: string;
  contextLength: number;
  free: boolean;
}

interface NousStatusInfo {
  loggedIn: boolean;
  account?: string | null;
  proxyRunning: boolean;
  freeModelCount: number;
  defaultModel: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  provider?: string;
  latencyMs?: number;
  actionsCount?: number;
}

const QUICK_PROMPTS = [
  'Isolate background using RTX Neural Roto Brush',
  'Key green screen cleanly with Keylight 1.2',
  'Enable bounce physics & gravity on selected layer',
  'Apply Noir cinematic grade + glow + wiggle',
];

const INITIAL_AGENT_MESSAGES: ChatMessage[] = [
  {
    role: 'assistant',
    text: 'Cosmic AI Agent ready. Connected to Nous Portal Free Models (:free) + Local RTX 5050 CUDA Neural VFX. Ask me to edit keyframes, physics, effects, expressions, cameras, or shaders.',
    provider: 'hybrid:nous+rtx',
  },
];
let persistedAgentMessages: ChatMessage[] = INITIAL_AGENT_MESSAGES;

const EFFECT_PARAM_ALIASES: Record<string, string> = {
  glowThreshold: 'threshold',
  glowRadius: 'radius',
  glowIntensity: 'intensity',
  blurRadius: 'radius',
};

const AiAgentPanel: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const composition = useStudioStore((s) => s.composition);
  const addClipEffect = useStudioStore((s) => s.addClipEffect);
  const removeClipEffect = useStudioStore((s) => s.removeClipEffect);
  const updateClipEffectParam = useStudioStore((s) => s.updateClipEffectParam);
  const updateClipEffectColorParam = useStudioStore((s) => s.updateClipEffectColorParam);
  const setNodeParams = useStudioStore((s) => s.setNodeParams);
  const addGeneratedLayer = useStudioStore((s) => s.addGeneratedLayer);
  const updateClip = useStudioStore((s) => s.updateClip);
  const updateClipTransform = useStudioStore((s) => s.updateClipTransform);
  const setClipParent = useStudioStore((s) => s.setClipParent);
  const setClipBlendMode = useStudioStore((s) => s.setClipBlendMode);
  const setClipExpression = useStudioStore((s) => s.setClipExpression);
  const upsertKeyframe = useStudioStore((s) => s.upsertKeyframe);
  const updateClipPhysics = useStudioStore((s) => s.updateClipPhysics);
  const applyBakedPhysicsKeyframes = useStudioStore((s) => s.applyBakedPhysicsKeyframes);
  const setShowRenderQueue = useStudioStore((s) => s.setShowRenderQueue);
  const setSelectedClipId = useStudioStore((s) => s.setSelectedClipId);

  const [mode, setMode] = useState<AgentMode>('hybrid');
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [cloudProvider, setCloudProvider] = useState<CloudProviderId>('nous');
  const [nousStatus, setNousStatus] = useState<NousStatusInfo | null>(null);
  const [nousModels, setNousModels] = useState<NousModelInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>('qwen/qwen4-max:free');
  const [oauthState, setOauthState] = useState<{
    deviceCode: string;
    userCode: string;
    verifyUrl: string;
    intervalSec: number;
  } | null>(null);
  const oauthTimerRef = useRef<number | null>(null);

  const [showSettings, setShowSettings] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [ollamaUrlDraft, setOllamaUrlDraft] = useState('http://127.0.0.1:11434');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => persistedAgentMessages);

  const appendMessage = (msg: ChatMessage) => {
    persistedAgentMessages = [...persistedAgentMessages, msg];
    setMessages(persistedAgentMessages);
  };

  const loadNousAndProviders = async () => {
    try {
      const [provRes, statusRes, modelsRes] = await Promise.all([
        fetch('/api/ai/agent/providers').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/ai/nous/status').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/ai/nous/models').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      if (provRes?.status === 'success') {
        setProviders(provRes.providers || []);
        if (provRes.config?.mode) setMode(provRes.config.mode);
        if (provRes.config?.preferredCloudProvider) setCloudProvider(provRes.config.preferredCloudProvider);
        if (provRes.config?.nousModel) setSelectedModel(provRes.config.nousModel);
        if (provRes.config?.ollamaUrl) setOllamaUrlDraft(provRes.config.ollamaUrl);
      }
      if (statusRes?.status === 'success') {
        setNousStatus(statusRes as NousStatusInfo);
      }
      if (modelsRes?.status === 'success' && Array.isArray(modelsRes.models) && modelsRes.models.length > 0) {
        setNousModels(modelsRes.models);
        setSelectedModel((prev) =>
          modelsRes.models.some((m: NousModelInfo) => m.id === prev) ? prev : modelsRes.models[0].id
        );
      }
    } catch {
      /* offline */
    }
  };

  useEffect(() => {
    void loadNousAndProviders();
    return () => {
      if (oauthTimerRef.current) window.clearTimeout(oauthTimerRef.current);
    };
  }, []);

  const openAuthUrl = (url: string) => {
    if (!url.startsWith('https://')) return;
    const api = (window.electronAPI as unknown as { openExternal?: (u: string) => Promise<unknown> } | undefined);
    if (api?.openExternal) {
      void api.openExternal(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const startNousSignIn = async () => {
    try {
      const r = await fetch('/api/ai/nous/auth/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openBrowser: true }),
      });
      const d = await r.json();
      if (d?.status === 'success' && d.device_code) {
        const iv = Math.max(5, Number(d.interval || 5));
        const verifyUrl = String(d.verification_uri_complete || d.verification_uri || 'https://portal.nousresearch.com');
        setOauthState({
          deviceCode: d.device_code,
          userCode: d.user_code || '',
          verifyUrl,
          intervalSec: iv,
        });
        openAuthUrl(verifyUrl);

        const pollOnce = async (code: string, delaySec: number) => {
          oauthTimerRef.current = window.setTimeout(async () => {
            try {
              const pr = await fetch('/api/ai/nous/auth/poll', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ deviceCode: code }),
              });
              const pd = await pr.json();
              if (pd?.status === 'authorized') {
                setOauthState(null);
                await loadNousAndProviders();
                return;
              }
              if (pd?.status === 'error') {
                setOauthState(null);
                return;
              }
              const nextSec = Math.max(5, Number(pd?.interval || delaySec));
              void pollOnce(code, nextSec);
            } catch {
              void pollOnce(code, Math.max(6, delaySec));
            }
          }, Math.max(5000, delaySec * 1000));
        };
        void pollOnce(d.device_code, iv);
      }
    } catch {
      /* ignore */
    }
  };

  const executeActions = (actions: Array<Record<string, any>>) => {
    const ph = usePlayheadStore.getState();

    for (const act of actions) {
      const st = useStudioStore.getState();
      const target = st.clips.find((c) => c.id === st.selectedClipId) ?? st.clips[0];

      if (act.type === 'apply_effect' && target) {
        setSelectedClipId(target.id);
        addClipEffect(target.id, String(act.name || 'Glow'), 'Effects');
        const updatedClip = useStudioStore.getState().clips.find((c) => c.id === target.id);
        const fx = updatedClip?.effects?.[updatedClip.effects.length - 1];
        if (fx) {
          if (act.params && typeof act.params === 'object') {
            for (const [rawKey, v] of Object.entries(act.params)) {
              const mappedKey = EFFECT_PARAM_ALIASES[rawKey] || rawKey;
              const numVal = typeof v === 'number' ? v : Number(v);
              if (Number.isFinite(numVal)) updateClipEffectParam(target.id, fx.id, mappedKey, numVal);
            }
          }
          if (act.colorParams && typeof act.colorParams === 'object') {
            for (const [k, v] of Object.entries(act.colorParams)) {
              if (typeof v === 'string') updateClipEffectColorParam(target.id, fx.id, k, v);
            }
          }
        }
      } else if (act.type === 'remove_effect' && target) {
        const fxName = String(act.name || '').toLowerCase();
        const fx = (target.effects ?? []).find((e) => e.name.toLowerCase().includes(fxName));
        if (fx) removeClipEffect(target.id, fx.id);
      } else if (act.type === 'color_grade') {
        setNodeParams({
          ...(typeof act.exposure === 'number' ? { exposure: act.exposure } : {}),
          ...(typeof act.contrast === 'number' ? { contrast: act.contrast } : {}),
          ...(typeof act.saturation === 'number' ? { saturation: act.saturation } : {}),
          ...(typeof act.vignette === 'number' ? { vignette: act.vignette } : {}),
          ...(typeof act.glowIntensity === 'number' ? { glowIntensity: act.glowIntensity } : {}),
        });
      } else if (act.type === 'add_layer') {
        addGeneratedLayer((act.kind || 'solid') as any, ph.currentFrame);
        if (act.name) {
          const updated = useStudioStore.getState().clips;
          const newest = updated[updated.length - 1];
          if (newest) updateClip(newest.id, { name: String(act.name) });
        }
      } else if (act.type === 'update_transform' && target) {
        updateClipTransform(target.id, {
          ...(Array.isArray(act.position) ? { position: act.position as [number, number, number] } : {}),
          ...(Array.isArray(act.scale) ? { scale: act.scale as [number, number, number] } : {}),
          ...(Array.isArray(act.rotation) ? { rotation: act.rotation as [number, number, number] } : {}),
          ...(typeof act.opacity === 'number' ? { opacity: act.opacity } : {}),
        });
      } else if (act.type === 'update_text' && target?.textConfig) {
        updateClip(target.id, {
          textConfig: {
            ...target.textConfig,
            ...(typeof act.content === 'string' ? { content: act.content } : {}),
            ...(typeof act.fontSize === 'number' ? { fontSize: act.fontSize } : {}),
            ...(typeof act.color === 'string' ? { color: act.color } : {}),
          },
        });
      } else if (act.type === 'set_parent' && target) {
        setClipParent(target.id, act.parentId ? String(act.parentId) : null);
      } else if (act.type === 'set_blend_mode' && target && act.blendMode) {
        setClipBlendMode(target.id, String(act.blendMode) as any);
      } else if (act.type === 'set_expression' && target) {
        setClipExpression(target.id, String(act.property || 'position.x'), String(act.expression || 'wiggle(2, 20)'));
      } else if (act.type === 'add_keyframe' && target && typeof act.value === 'number') {
        const f = typeof act.frame === 'number' ? Math.round(act.frame) : ph.currentFrame;
        const prop = String(act.property || 'position.x');
        upsertKeyframe(target.id, prop, {
          id: `ai-kf-${prop}-${f}-${Date.now()}`,
          frame: f,
          value: act.value,
          easing: (act.easing || 'easeInOut') as any,
        });
      } else if (act.type === 'set_physics' && target) {
        updateClipPhysics(target.id, {
          enabled: act.enabled !== false,
          ...(act.bodyType ? { bodyType: act.bodyType } : {}),
          ...(typeof act.gravityX === 'number' ? { gravityX: act.gravityX } : {}),
          ...(typeof act.gravityY === 'number' ? { gravityY: act.gravityY } : {}),
          ...(typeof act.bounce === 'number' ? { bounce: act.bounce } : {}),
          ...(typeof act.friction === 'number' ? { friction: act.friction } : {}),
          ...(typeof act.initialVx === 'number' ? { initialVx: act.initialVx } : {}),
          ...(typeof act.initialVy === 'number' ? { initialVy: act.initialVy } : {}),
          ...(typeof act.angularVelocity === 'number' ? { angularVelocity: act.angularVelocity } : {}),
        });
      } else if (act.type === 'bake_physics' && target) {
        const samples = PhysicsSimulationEngine.bakePhysicsToKeyframes(
          st.clips,
          st.composition,
          target.id,
          target.startFrame,
          target.startFrame + target.durationFrames,
          2
        );
        applyBakedPhysicsKeyframes(target.id, samples);
      } else if (act.type === 'set_playhead' && typeof act.frame === 'number') {
        ph.setCurrentFrame(Math.max(0, Math.min(st.composition.durationFrames, Math.round(act.frame))));
      } else if (act.type === 'ram_preview') {
        window.dispatchEvent(new CustomEvent('cx:ram-preview'));
      } else if (act.type === 'open_panel' && act.panelId) {
        window.dispatchEvent(new CustomEvent('cx:panel', { detail: String(act.panelId) }));
      } else if (act.type === 'open_render_queue') {
        setShowRenderQueue(true);
      }
    }
  };

  const sendPrompt = async (textOverride?: string) => {
    const q = (textOverride ?? prompt).trim();
    if (!q || busy) return;
    setPrompt('');
    setBusy(true);
    const nextHistory = persistedAgentMessages.slice(-8).map((m) => ({ role: m.role, text: m.text }));
    appendMessage({ role: 'user', text: q });

    const selected = clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null;
    const currentFrame = usePlayheadStore.getState().currentFrame;
    try {
      const res = await fetch('/api/ai/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: q,
          mode,
          provider: mode === 'cloud' ? cloudProvider : undefined,
          model: cloudProvider === 'nous' ? selectedModel : undefined,
          history: nextHistory,
          context: {
            composition,
            currentFrame,
            selectedClip: selected
              ? {
                  id: selected.id,
                  name: selected.name,
                  type: selected.type,
                  transform: selected.transform,
                  parentId: selected.parentId ?? null,
                  blendMode: selected.blendMode || 'source-over',
                  effects: (selected.effects ?? []).map((e) => e.name),
                  physics: selected.physics ?? null,
                  textConfig: selected.textConfig ?? null,
                }
              : null,
            layers: clips.map((c) => ({ id: c.id, name: c.name, type: c.type, startFrame: c.startFrame, durationFrames: c.durationFrames })),
          },
        }),
      });
      const d = await res.json();
      const actions = Array.isArray(d?.actions) ? d.actions : [];
      appendMessage({
        role: 'assistant',
        text: d?.reply || 'Done.',
        provider: d?.providerUsed || 'local:rtx-native',
        latencyMs: d?.latencyMs,
        actionsCount: actions.length,
      });
      if (actions.length > 0) executeActions(actions);
    } catch (err) {
      appendMessage({
        role: 'assistant',
        text: err instanceof Error ? err.message : 'Agent request failed',
      });
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch('/api/ai/agent/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode,
        preferredCloudProvider: cloudProvider,
        nousModel: selectedModel,
        ollamaUrl: ollamaUrlDraft,
        ...(apiKeyDraft.trim() ? { apiKeys: { [cloudProvider]: apiKeyDraft.trim() } } : {}),
      }),
    });
    setApiKeyDraft('');
    setShowSettings(false);
    void loadNousAndProviders();
  };

  const modelItems = (
    nousModels.length > 0
      ? nousModels.map((m) => ({ value: m.id, label: m.id.replace(':free', '') }))
      : [{ value: 'qwen/qwen4-max:free', label: 'qwen/qwen4-max' }]
  );

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span>Cosmic AI Agent</span>
        <button type="button" className="ae-mini-btn" onClick={() => setShowSettings((s) => !s)}>
          {showSettings ? 'Close' : '⚙ Config'}
        </button>
      </div>

      {/* Nous Portal Authentication + Free Models Bar */}
      <div className="ai-nous-bar">
        {nousStatus?.loggedIn ? (
          <>
            <span style={{ color: '#6ee7b7' }}>
              ● Nous Portal · {nousStatus.account || 'Connected'}
            </span>
            <span className="noir-chip" style={{ fontSize: 9 }}>
              {nousStatus.freeModelCount || modelItems.length} Free
            </span>
          </>
        ) : (
          <>
            <span style={{ color: '#fcd34d' }}>○ Nous Portal Disconnected</span>
            <button type="button" className="ae-mini-btn is-primary" onClick={() => void startNousSignIn()}>
              Sign In to Nous Portal
            </button>
          </>
        )}
      </div>

      {oauthState && (
        <div className="ai-oauth-banner">
          <div>
            Enter code <b style={{ color: '#f0abfc' }}>{oauthState.userCode}</b> on Nous Portal:
          </div>
          <button type="button" className="ae-mini-btn is-primary" onClick={() => openAuthUrl(oauthState.verifyUrl)}>
            Open Nous Portal Sign-In ↗
          </button>
        </div>
      )}

      {cloudProvider === 'nous' && (
        <div style={{ marginBottom: 6 }}>
          <HorizontalBarrelWheelPicker<string>
            ariaLabel="Nous Free Model"
            items={modelItems}
            value={selectedModel}
            height={24}
            itemWidth={138}
            onChange={(_i, val) => {
              setSelectedModel(val);
              void fetch('/api/ai/agent/config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ nousModel: val }),
              });
            }}
          />
        </div>
      )}

      <HorizontalBarrelWheelPicker<AgentMode>
        ariaLabel="AI Agent Routing Mode"
        items={[
          { value: 'hybrid', label: 'Hybrid Auto' },
          { value: 'local', label: 'Local RTX' },
          { value: 'cloud', label: 'Cloud LLM' },
        ]}
        value={mode}
        height={24}
        itemWidth={94}
        onChange={(_i, val) => setMode(val)}
      />

      {showSettings && (
        <form className="ae-fx-card" style={{ marginTop: 6 }} onSubmit={saveSettings}>
          <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />AI Provider &amp; Keys</div>
          <HorizontalBarrelWheelPicker<CloudProviderId>
            ariaLabel="Cloud Model Provider"
            items={[
              { value: 'nous', label: 'Nous Free' },
              { value: 'gemini', label: 'Gemini' },
              { value: 'openai', label: 'OpenAI' },
              { value: 'anthropic', label: 'Claude' },
              { value: 'openrouter', label: 'OpenRouter' },
            ]}
            value={cloudProvider}
            height={22}
            itemWidth={82}
            onChange={(_i, val) => setCloudProvider(val)}
          />
          {cloudProvider !== 'nous' && (
            <input
              type="password"
              className="noir-input"
              style={{ marginTop: 6 }}
              placeholder={`Enter ${cloudProvider.toUpperCase()} API key…`}
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
            />
          )}
          <input
            className="noir-input"
            style={{ marginTop: 5 }}
            placeholder="Ollama URL (http://127.0.0.1:11434)"
            value={ollamaUrlDraft}
            onChange={(e) => setOllamaUrlDraft(e.target.value)}
          />
          <button type="submit" className="ae-mini-btn is-primary" style={{ width: '100%', marginTop: 6 }}>
            Save Agent Routing
          </button>
        </form>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
        {providers.slice(0, 5).map((p) => (
          <span
            key={p.id}
            className="noir-chip"
            style={{
              fontSize: 9,
              opacity: p.available ? 1 : 0.45,
              borderColor: p.available ? 'rgba(52, 211, 153, 0.35)' : undefined,
            }}
            title={p.detail}
          >
            ● {p.id}
          </span>
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp}
            type="button"
            className="ae-mini-btn"
            style={{ fontSize: 9.5 }}
            onClick={() => void sendPrompt(qp)}
          >
            ⚡ {qp.split(' ').slice(0, 3).join(' ')}
          </button>
        ))}
      </div>

      <div className="noir-agent-chat">
        {messages.map((m, idx) => (
          <div key={idx} className={`noir-agent-msg is-${m.role}`}>
            <div>{m.text}</div>
            {m.role === 'assistant' && (m.provider || m.actionsCount) && (
              <div className="noir-agent-meta">
                {m.provider}
                {m.latencyMs != null ? ` · ${m.latencyMs}ms` : ''}
                {m.actionsCount ? ` · ${m.actionsCount} action(s)` : ''}
              </div>
            )}
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt();
        }}
        style={{ display: 'flex', gap: 4, marginTop: 6 }}
      >
        <input
          className="noir-input"
          placeholder="Ask Cosmic AI (Effects, Physics, Keyframes, Expr)…"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
        <button type="submit" className="ae-mini-btn is-primary" disabled={busy || !prompt.trim()}>
          {busy ? '…' : 'Run'}
        </button>
      </form>
    </div>
  );
};

export default AiAgentPanel;
