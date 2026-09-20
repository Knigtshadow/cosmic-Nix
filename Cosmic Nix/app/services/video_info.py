"""
Video Info Service - Extracts metadata from video files using FFmpeg
"""

import subprocess
import json
import os

def get_video_metadata(video_path: str) -> dict:
    """
    Extract metadata from a video file.
    
    Args:
        video_path: Path to the video file
        
    Returns:
        Dictionary with video metadata
    """
    metadata = {
        'path': video_path,
        'filename': '',
        'extension': '',
        'format': {
            'name': '',
            'duration': 0.0,
            'bit_rate': 0,
            'size': 0,
        },
        'video_stream': {
            'codec_name': '',
            'codec_type': '',
            'width': 0,
            'height': 0,
            'display_aspect_ratio': '',
            'frame_rate': 0.0,
            'duration': 0.0,
            'bit_rate': 0
        },
        'audio_stream': None,
    }
    
    try:
        probe_cmd = [
            'ffprobe',
            '-v', 'quiet',
            '-print_format', 'json',
            '-show_format',
            '-show_streams',
            video_path
        ]
        
        result = subprocess.run(
            probe_cmd,
            capture_output=True,
            text=True,
            timeout=30
        )
        
        if result.returncode != 0:
            metadata['error'] = f"FFprobe failed: {result.stderr}"
            return metadata
        
        data = json.loads(result.stdout)
        
        # Parse format information
        if 'format' in data:
            fmt = data['format']
            metadata['format']['name'] = fmt.get('format_name', '')
            
            # Handle string values from FFprobe (all values come as strings)
            duration_str = fmt.get('duration', '0')
            metadata['format']['duration'] = float(duration_str) if duration_str else 0.0
            
            bit_rate_str = fmt.get('bit_rate', '0')
            metadata['format']['bit_rate'] = int(bit_rate_str) if bit_rate_str else 0
            
            size_str = fmt.get('size', '0')
            size = int(size_str) if size_str else 0
            if size > 0:
                metadata['format']['size'] = size
        
        # Parse video stream
        if 'streams' in data:
            for stream in data['streams']:
                if stream.get('codec_type') == 'video':
                    # Handle string values from FFprobe
                    width_str = stream.get('width', '0')
                    height_str = stream.get('height', '0')
                    duration_str = stream.get('duration', '0')
                    bit_rate_str = stream.get('bit_rate', '0')
                    frame_rate_str = stream.get('r_frame_rate', '0')
                    
                    # Parse frame rate (can be "30/1" format)
                    if '/' in str(frame_rate_str):
                        try:
                            num, den = str(frame_rate_str).split('/')
                            frame_rate = float(num) / float(den) if float(den) != 0 else 0.0
                        except:
                            frame_rate = 0.0
                    else:
                        frame_rate = float(frame_rate_str) if frame_rate_str else 0.0
                    
                    metadata['video_stream'] = {
                        'codec_name': stream.get('codec_name', ''),
                        'codec_type': stream.get('codec_type', ''),
                        'width': int(width_str) if width_str else 0,
                        'height': int(height_str) if height_str else 0,
                        'display_aspect_ratio': stream.get('display_aspect_ratio', ''),
                        'frame_rate': frame_rate,
                        'duration': float(duration_str) if duration_str else 0.0,
                        'bit_rate': int(bit_rate_str) if bit_rate_str else 0
                    }
                    break
        
        # Parse audio stream (if exists)
        for stream in data['streams']:
            if stream.get('codec_type') == 'audio':
                metadata['audio_stream'] = {
                    'codec_name': stream.get('codec_name', ''),
                    'codec_type': stream.get('codec_type', ''),
                    'sample_rate': int(stream.get('sample_rate', 0)),
                    'channels': int(stream.get('channels', 0)),
                }
                break
        
        metadata['filename'] = video_path.split('/')[-1] if '/' in video_path else video_path.split('\\')[-1]
        metadata['extension'] = metadata['filename'].split('.')[-1].lower() if '.' in metadata['filename'] else ''
        
    except subprocess.TimeoutExpired:
        metadata['error'] = "FFprobe timeout"
    except Exception as e:
        metadata['error'] = str(e)
    
    return metadata


def create_test_video(output_path: str, duration: float = 30, resolution: str = "1280x720") -> dict:
    """
    Create a simple test video using FFmpeg.
    
    Args:
        output_path: Path for the output video
        duration: Video duration in seconds
        resolution: Video resolution (e.g., "1280x720")
        
    Returns:
        Dictionary with creation result
    """
    result = {
        'success': False,
        'path': output_path,
        'error': None
    }
    
    try:
        cmd = [
            'ffmpeg',
            '-y',
            '-f', 'lavfi',
            '-i', f'testsrc=duration={duration}:size={resolution}:rate=30',
            '-f', 'lavfi',
            '-i', f'sine=frequency=440:duration={duration}',
            '-c:v', 'libx264',
            '-c:a', 'aac',
            '-pix_fmt', 'yuv420p',
            '-shortest',
            output_path
        ]
        
        subprocess.run(cmd, check=True, timeout=120)
        result['success'] = True
        result['message'] = f"Test video created: {output_path}"
        
    except subprocess.CalledProcessError as e:
        result['error'] = f"FFmpeg error: {str(e)}"
    except subprocess.TimeoutExpired:
        result['error'] = "FFmpeg timeout"
    except Exception as e:
        result['error'] = str(e)
    
    return result


if __name__ == "__main__":
    print("Video Info Service - Test")
    print("-" * 40)
    
    # Test metadata extraction
    test_path = "demo_test/VID-20260913-WA0069.mp4"
    if os.path.exists(test_path):
        metadata = get_video_metadata(test_path)
        print(f"Video: {metadata['filename']}")
        print(f"Duration: {metadata['format']['duration']:.1f}s")
        print(f"Resolution: {metadata['video_stream']['width']}x{metadata['video_stream']['height']}")
        print(f"Codec: {metadata['video_stream']['codec_name']}")
    else:
        print(f"Test video not found: {test_path}")
        print("Create one with: create_test_video('demo_test/VID-20260913-WA0069.mp4')")
