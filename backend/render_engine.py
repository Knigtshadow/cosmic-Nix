#!/usr/bin/env python3
"""
Video Editor AI - Render Engine
Headless rendering integration with After Effects aerender.exe and FFmpeg.
Supports: AE project rendering, multi-frame rendering (MFR), FFmpeg encoding.
"""

import subprocess
import os
import json
import time
import threading
from pathlib import Path
from typing import Optional, Dict, List, Any, Callable
from datetime import datetime

# After Effects 2026 paths (from AE2026_KNOWLEDGE.md)
AE_INSTALL_PATH = Path(r"E:/Adobe Apps/Adobe After Effects 2026")
AE_AERENDER = AE_INSTALL_PATH / "Support Files" / "aerender.exe"
AE_AFTERFX = AE_INSTALL_PATH / "Support Files" / "AfterFX.exe"

# FFmpeg path (from system PATH or local)
FFMPEG_PATH = "ffmpeg"  # Uses system PATH


class AERenderEngine:
    """
    Render engine supporting:
    1. After Effects aerender.exe for headless project rendering
    2. FFmpeg for video processing/encoding
    3. Multi-frame rendering (MFR) for RTX 5050 optimization
    """
    
    def __init__(self):
        self.ae_available = AE_AERENDER.exists()
        self.ffmpeg_available = self._check_ffmpeg()
        self.active_jobs: Dict[int, Dict] = {}
        self.job_callback: Optional[Callable] = None
        
    def _check_ffmpeg(self) -> bool:
        """Check if FFmpeg is available"""
        try:
            result = subprocess.run(
                ['ffmpeg', '-version'],
                capture_output=True,
                text=True,
                timeout=5
            )
            return result.returncode == 0
        except (FileNotFoundError, subprocess.TimeoutExpired):
            return False
    
    def get_render_capabilities(self) -> Dict:
        """Get available render capabilities"""
        return {
            'ae_render': self.ae_available,
            'ffmpeg': self.ffmpeg_available,
            'ae_path': str(AE_AERENDER) if self.ae_available else None,
            'ae_version': '26.2' if self.ae_available else None,
            'mfr_supported': self.ae_available,  # MFR requires AE
            'gpu_acceleration': True,  # RTX 5050 has CUDA
            'supported_formats': [
                'mp4', 'mov', 'avi', 'mkv', 'webm',
                'prores', 'dnxhd', 'image_sequence', 'gif'
            ]
        }
    
    def generate_project_jsx(self, project_data: Dict, output_path: str) -> str:
        """
        Generate ExtendScript (.jsx) to build an After Effects project.
        Inspired by commandLineRenderer.jsx patterns.
        """
        comp_name = project_data.get('comp_name', 'MainTimeline')
        width = project_data.get('width', 1920)
        height = project_data.get('height', 1080)
        fps = project_data.get('fps', 30)
        duration = project_data.get('duration', 10)
        bg_color = project_data.get('background_color', [0, 0, 0])
        
        jsx = f'''// Auto-generated project script for Video Editor AI
// Generated: {datetime.now().isoformat()}

(function() {{
    // Create new project
    app.newProject();
    
    // Create composition
    var comp = app.project.items.addComp(
        "{comp_name}",
        {width},
        {height},
        1,  // pixel aspect ratio
        {duration},  // duration in seconds
        {fps}  // frames per second
    );
    
    // Set background color
    comp.backgroundColor = [{
        bg_color[0] / 255 if len(bg_color) > 0 else 0}, 
        {bg_color[1] / 255 if len(bg_color) > 1 else 0}, 
        {bg_color[2] / 255 if len(bg_color) > 2 else 0}];
    
    // Save and close
    app.project.save("{output_path}");
    app.project.close(CloseOptions.SAVE_COPY);
    
    // Report completion
    $.writeln("Project created: {output_path}");
}})();
'''
        return jsx
    
    def generate_timeline_jsx(self, timeline_data: Dict, project_path: str) -> str:
        """
        Generate JSX to build timeline from video editor data.
        Adds layers, clips, effects to composition.
        """
        comp_name = timeline_data.get('comp_name', 'MainTimeline')
        
        # Build layer data
        layers_js = ""
        for i, layer in enumerate(timeline_data.get('layers', [])):
            layer_name = layer.get('name', f'Layer_{i+1}')
            layer_type = layer.get('type', 'video')
            source_path = layer.get('source_path', '')
            in_point = layer.get('in_point', 0)
            out_point = layer.get('out_point', 10)
            duration = out_point - in_point
            
            layers_js += f'''
    // Layer {i+1}: {layer_name}
    var layer_{i} = comp.layers.add({{
        name: "{layer_name}",
        inPoint: {in_point},
        outPoint: {out_point},
        startTime: 0
    }});
'''
            
            # Add effects if present
            effects = layer.get('effects', [])
            if effects:
                for j, effect in enumerate(effects):
                    effect_name = effect.get('name', 'Transform')
                    effect_params = effect.get('parameters', {})
                    
                    # Set effect parameters
                    param_js = ""
                    for key, value in effect_params.items():
                        if isinstance(value, (int, float)):
                            param_js += f'    layer_{i}.effect("{effect_name}").("{key}").setValue({value});\n'
                        elif isinstance(value, list):
                            param_js += f'    layer_{i}.effect("{effect_name}").("{key}").setValue([{", ".join(str(v) for v in value)}]);\n'
                        else:
                            param_js += f'    layer_{i}.effect("{effect_name}").("{key}").setValue("{value}");\n'
                    
                    layers_js += f'''
    // Effect: {effect_name}
    var effect_{i}_{j} = layer_{i}.property("Effects").addProperty("{effect_name}");
{param_js}
'''
        
        jsx = f'''// Timeline generation script for Video Editor AI
// Generated: {datetime.now().isoformat()}

(function() {{
    // Open existing project
    app.open("{project_path}");
    
    var comp = app.project.item(1);  // First composition
    
    {layers_js}
    
    app.project.save();
    $.writeln("Timeline generated: {project_path}");
}})();
'''
        return jsx
    
    def render_with_ae(self, project_path: str, comp_name: str = None,
                       output_path: str = None, start_frame: int = 0,
                       end_frame: int = None, settings: Dict = None) -> Dict:
        """
        Render using After Effects aerender.exe headless engine.
        Uses MFR (Multi-Frame Rendering) optimized for RTX 5050.
        """
        if not self.ae_available:
            return {'success': False, 'error': 'After Effects not found'}
        
        if not project_path or not os.path.exists(project_path):
            return {'success': False, 'error': 'Project file not found'}
        
        # Build aerender command
        cmd = [str(AE_AERENDER)]
        
        # Required parameters
        cmd.extend(['-project', project_path])
        
        if comp_name:
            cmd.extend(['-comp', comp_name])
        
        if output_path:
            cmd.extend(['-output', output_path])
        
        # Frame range
        if start_frame is not None:
            cmd.extend(['-s', str(start_frame + 1)])  # aerender uses 1-based frame numbers
        if end_frame is not None:
            cmd.extend(['-e', str(end_frame + 1)])
        
        # Apply templates (optional)
        if settings:
            if settings.get('render_template'):
                cmd.extend(['-RStemplate', settings['render_template']])
            if settings.get('output_template'):
                cmd.extend(['-OMtemplate', settings['output_template']])
        
        # MFR settings (optimized for RTX 5050)
        cmd.extend(['-mfr', 'ON', '80'])  # Enable MFR, 80% CPU
        
        # Memory usage (for 16GB RAM system)
        if settings and settings.get('memory_usage'):
            cmd.extend(['-mem_usage', str(settings['memory_usage'][0]), str(settings['memory_usage'][1])])
        else:
            cmd.extend(['-mem_usage', '60', '85'])  # 60% disk cache, 85% RAM
        
        # Logging
        log_path = str(Path(project_path).parent / 'render_log.txt')
        cmd.extend(['-log', log_path])
        
        # Suppress dialogs
        cmd.append('-close')
        cmd.append('SAVE_CHANGES')
        
        try:
            # Start rendering
            process = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True
            )
            
            # Monitor progress (optional callback)
            job_id = id(process)
            self.active_jobs[job_id] = {
                'process': process,
                'project_path': project_path,
                'output_path': output_path,
                'start_time': time.time(),
                'status': 'rendering'
            }
            
            # Read output with timeout
            stdout, stderr = process.communicate(timeout=3600)  # 1 hour timeout
            
            # Clean up job
            del self.active_jobs[job_id]
            
            return {
                'success': process.returncode == 0,
                'returncode': process.returncode,
                'stdout': stdout,
                'stderr': stderr,
                'log_path': log_path,
                'message': 'Render completed' if process.returncode == 0 else 'Render failed'
            }
            
        except subprocess.TimeoutExpired:
            process.kill()
            return {'success': False, 'error': 'Render timeout (1 hour exceeded)'}
        except Exception as e:
            return {'success': False, 'error': str(e)}
    
    def render_with_ffmpeg(self, input_path: str, output_path: str,
                           settings: Dict = None) -> Dict:
        """
        Render/encode video using FFmpeg.
        Supports: H.264, H.265, WebM, ProRes, DNxHD, GIF.
        """
        if not self.ffmpeg_available:
            return {'success': False, 'error': 'FFmpeg not found'}
        
        if not input_path or not os.path.exists(input_path):
            return {'success': False, 'error': 'Input file not found'}
        
        settings = settings or {}
        
        # Build FFmpeg command
        cmd = [FFMPEG_PATH, '-y']
        
        # Input
        cmd.extend(['-i', input_path])
        
        # Video codec and settings
        video_codec = settings.get('video_codec', 'libx264')
        crf = settings.get('crf', 23)
        preset = settings.get('preset', 'medium')
        tune = settings.get('tune', 'film')
        
        if video_codec in ['libx264', 'libx265']:
            cmd.extend(['-c:v', video_codec])
            cmd.extend(['-crf', str(crf)])
            cmd.extend(['-preset', preset])
            cmd.extend(['-tune', tune])
            cmd.extend(['-pix_fmt', 'yuv420p'])
            
            # Hardware acceleration for RTX 5050 (NVENC)
            if settings.get('hardware_acceleration') and video_codec == 'libx264':
                cmd.extend(['-c:v', 'h264_nvenc'])
                cmd.extend(['-preset', 'p5'])
                cmd.extend(['-tune', 'hq'])
                cmd.extend(['-rc', 'vbr'])
                cmd.extend(['-rc-lookahead', '10'])
            
        elif video_codec == 'libvpx-vp9':
            cmd.extend(['-c:v', 'libvpx-vp9'])
            cmd.extend(['-crf', str(crf)])
            cmd.extend(['-b:v', '0'])
            cmd.extend(['-pix_fmt', 'yuva420p'])
            
        elif video_codec == 'prores':
            cmd.extend(['-c:v', 'prores_ks'])
            cmd.extend(['-profile', str(settings.get('prores_profile', 3))])
            
        elif video_codec == 'dnxhd':
            cmd.extend(['-c:v', 'dnxhd'])
            cmd.extend(['-b:v', str(settings.get('dnxhd_bitrate', '36M'))])
            
        elif video_codec == 'gif':
            cmd.extend(['-c:v', 'gif'])
        
        # Audio settings
        if not settings.get('no_audio', False):
            audio_codec = settings.get('audio_codec', 'aac')
            audio_bitrate = settings.get('audio_bitrate', '192k')
            
            if audio_codec == 'aac':
                cmd.extend(['-c:a', 'aac', '-b:a', audio_bitrate])
            elif audio_codec == 'mp3':
                cmd.extend(['-c:a', 'mp3', '-b:a', audio_bitrate])
            elif audio_codec == 'copy':
                cmd.extend(['-c:a', 'copy'])
        
        # Video filters
        if settings.get('filters'):
            filter_chain = settings['filters']
            if isinstance(filter_chain, list):
                filter_chain = ','.join(filter_chain)
            cmd.extend(['-vf', filter_chain])
        
        # Frame rate
        if settings.get('fps'):
            cmd.extend(['-r', str(settings['fps'])])
        
        # Resolution
        if settings.get('width') and settings.get('height'):
            cmd.extend(['-vf', f'scale={settings["width"]}:{settings["height"]}'])
        
        # Output
        cmd.append(output_path)
        
        try:
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=3600  # 1 hour
            )
            
            if result.returncode == 0:
                return {
                    'success': True,
                    'output': output_path,
                    'message': 'FFmpeg encode complete'
                }
            else:
                return {
                    'success': False,
                    'error': result.stderr[:1000] if result.stderr else 'Unknown FFmpeg error'
                }
                
        except subprocess.TimeoutExpired:
            return {'success': False, 'error': 'FFmpeg timeout (1 hour exceeded)'}
        except Exception as e:
            return {'success': False, 'error': str(e)}
    
    def create_test_render(self, output_path: str, duration: float = 10,
                           resolution: str = '1920x1080', fps: int = 30) -> Dict:
        """Create a test render using FFmpeg test sources"""
        output_path = Path(output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        
        cmd = [
            FFMPEG_PATH, '-y',
            '-f', 'lavfi', '-i', f'color=c=black:size={resolution}:rate={fps}:duration={duration}',
            '-f', 'lavfi', '-i', f'testsrc=size={resolution}:rate={fps}:duration={duration}:sar=1',
            '-f', 'lavfi', '-i', f'sine=frequency=440:duration={duration}:sample_rate=48000',
            '-c:v', 'libx264',
            '-preset', 'fast',
            '-crf', '18',
            '-c:a', 'aac',
            '-b:a', '192k',
            '-shortest',
            str(output_path)
        ]
        
        try:
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            
            if result.returncode == 0:
                return {
                    'success': True,
                    'path': str(output_path),
                    'message': 'Test render created'
                }
            else:
                return {
                    'success': False,
                    'error': result.stderr[:500]
                }
        except Exception as e:
            return {'success': False, 'error': str(e)}
    
    def stop_render(self, job_id: int) -> bool:
        """Stop an active render job"""
        if job_id in self.active_jobs:
            process = self.active_jobs[job_id]['process']
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
            return True
        return False
    
    def get_job_status(self, job_id: int) -> Optional[Dict]:
        """Get status of a render job"""
        return self.active_jobs.get(job_id)


# Global render engine instance
render_engine: Optional[AERenderEngine] = None


def get_render_engine() -> AERenderEngine:
    """Get or create render engine instance"""
    global render_engine
    if render_engine is None:
        render_engine = AERenderEngine()
    return render_engine
