/**
 * Video Library Manager
 * Handles video uploads, library display, selection, and deletion
 */

// Video library state
const VideoLibrary = {
    videos: [],  // Array of video objects from API
    
    // Initialize library (load from server)
    async init() {
        await this.loadVideos();
        this.render();
    },
    
    // Load videos from server
    async loadVideos() {
        try {
            const response = await fetch('/api/video/library');
            if (response.ok) {
                const data = await response.json();
                this.videos = data.videos || [];
            }
        } catch (error) {
            console.error('Failed to load video library:', error);
        }
    },
    
    // Add a video (after upload)
    addVideo(videoData) {
        // Check if already exists
        const existing = this.videos.find(v => v.path === videoData.path);
        if (!existing) {
            this.videos.unshift(videoData);  // Add to beginning
            this.render();
        }
    },
    
    // Remove a video
    async removeVideo(videoPath) {
        try {
            const response = await fetch('/api/video/delete', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: videoPath })
            });
            
            if (response.ok) {
                // Remove from local list
                this.videos = this.videos.filter(v => v.path !== videoPath);
                this.render();
                return true;
            }
        } catch (error) {
            console.error('Failed to delete video:', error);
        }
        return false;
    },
    
    // Get video by path
    getVideo(path) {
        return this.videos.find(v => v.path === path);
    },
    
    // Get currently selected video
    getSelected() {
        const selected = document.querySelector('.video-thumb.selected');
        if (selected) {
            const path = selected.dataset.path;
            return this.getVideo(path);
        }
        return null;
    },
    
    // Select a video
    selectVideo(path) {
        // Remove selection from all
        document.querySelectorAll('.video-thumb').forEach(el => {
            el.classList.remove('selected');
        });
        
        // Add selection to clicked
        const thumb = document.querySelector(`.video-thumb[data-path="${path}"]`);
        if (thumb) {
            thumb.classList.add('selected');
        }
        
        // Update metadata display
        const video = this.getVideo(path);
        if (video) {
            this.updateMetadataDisplay(video);
        }
    },
    
    // Update metadata display
    updateMetadataDisplay(video) {
        const metadataPanel = document.getElementById('video-metadata');
        if (!metadataPanel || !video) return;
        
        const fmt = video.format || {};
        const stream = video.video_stream || {};
        const audio = video.audio_stream || {};
        
        metadataPanel.innerHTML = `
            <div class="video-metadata-content">
                <div class="flex items-center gap-2 mb-2">
                    <div class="w-10 h-10 rounded overflow-hidden bg-black/50 flex-shrink-0">
                        <img src="/api/video/thumbnail?path=${encodeURIComponent(video.path)}" 
                             class="w-full h-full object-cover" alt="thumbnail">
                    </div>
                    <div>
                        <div class="text-white text-xs font-medium truncate">${video.filename || video.path.split('/').pop()}</div>
                        <div class="text-[9px] font-mono text-brand-muted">${video.path}</div>
                    </div>
                </div>
                <div class="grid grid-cols-2 gap-x-3 gap-y-1 text-[9px] mt-2">
                    <span class="text-brand-muted">Duration</span>
                    <span class="text-brand-text">${this.formatTime(fmt.duration || 0)}</span>
                    
                    <span class="text-brand-muted">Resolution</span>
                    <span class="text-brand-text">${stream.width || '?'} × ${stream.height || '?'}</span>
                    
                    <span class="text-brand-muted">FPS</span>
                    <span class="text-brand-text">${stream.frame_rate || '?'}</span>
                    
                    <span class="text-brand-muted">Codec</span>
                    <span class="text-brand-text">${stream.codec || '?'}</span>
                    
                    <span class="text-brand-muted">Bitrate</span>
                    <span class="text-brand-text">${((fmt.bit_rate || 0) / 1000).toFixed(1)} kbps</span>
                    
                    <span class="text-brand-muted">Size</span>
                    <span class="text-brand-text">${((fmt.size || 0) / (1024*1024)).toFixed(2)} MB</span>
                    
                    ${audio.codec ? `
                    <span class="text-brand-muted">Audio</span>
                    <span class="text-brand-text">${audio.codec} / ${audio.sample_rate || '?'}Hz</span>
                    ` : ''}
                </div>
            </div>
        `;
    },
    
    // Format time in HH:MM:SS
    formatTime(seconds) {
        if (!seconds || seconds < 0) return '00:00:00';
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    },
    
    // Render the video library
    render() {
        const libraryContainer = document.getElementById('video-library-grid');
        if (!libraryContainer) return;
        
        if (this.videos.length === 0) {
            libraryContainer.innerHTML = `
                <div class="col-span-full flex flex-col items-center justify-center py-8 text-brand-muted">
                    <i data-lucide="film" class="w-8 h-8 mb-2 opacity-50"></i>
                    <p class="text-xs">No videos uploaded yet</p>
                    <p class="text-[9px] mt-1">Drag & drop or click to upload</p>
                </div>
            `;
            return;
        }
        
        libraryContainer.innerHTML = this.videos.map(video => {
            const isSelected = video.path === this.getSelected()?.path;
            const thumbSrc = video.thumbnail || `/api/video/thumbnail?path=${encodeURIComponent(video.path)}`;
            
            return `
                <div class="video-thumb ${isSelected ? 'selected' : ''} group relative bg-black/50 border border-white/10 rounded hover:border-brand-blue cursor-pointer overflow-hidden" 
                     data-path="${video.path}" 
                     draggable="true"
                     onclick="VideoLibrary.selectVideo('${video.path.replace(/'/g, "\\'")}')"
                     ondragstart="VideoLibrary.onDragStart(event, '${video.path.replace(/'/g, "\\'")}')">
                    
                    <!-- Thumbnail -->
                    <div class="aspect-video relative">
                        <img src="${thumbSrc}" 
                             class="w-full h-full object-cover"
                             alt="${video.filename || ''}" 
                             loading="lazy"
                             onerror="this.parentElement.innerHTML='<div class=\\'flex items-center justify-center h-full\\'><i data-lucide=\\'play\\' class=\\'w-6 h-6 text-brand-muted\\'></i></div>'">
                        
                        <!-- Duration badge -->
                        <div class="absolute bottom-1 right-1 bg-black/80 text-[9px] font-mono px-1 rounded text-white">
                            ${this.formatTime(video.format?.duration || 0)}
                        </div>
                        
                        <!-- Selection indicator -->
                        ${isSelected ? '<div class="absolute inset-0 border-2 border-brand-blue rounded"></div>' : ''}
                    </div>
                    
                    <!-- Filename -->
                    <div class="px-1 py-0.5 text-[9px] font-mono bg-black/60 truncate text-white/80">
                        ${video.filename || video.path.split('/').pop()}
                    </div>
                    
                    <!-- Delete button (shown on hover) -->
                    <button onclick="event.stopPropagation(); VideoLibrary.removeVideo('${video.path.replace(/'/g, "\\'")}')"
                            class="absolute top-1 right-1 w-5 h-5 bg-brand-red/80 hover:bg-brand-red text-white rounded opacity-0 group-hover:opacity-100 flex items-center justify-center transition"
                            title="Remove video">
                        <i data-lucide="x" class="w-3 h-3"></i>
                    </button>
                </div>
            `;
        }).join('');
        
        // Re-initialize Lucide icons
        if (window.lucide) {
            lucide.createIcons();
        }
    },
    
    // Handle drag start for timeline
    onDragStart(event, videoPath) {
        const video = this.getVideo(videoPath);
        if (video) {
            event.dataTransfer.setData('text/plain', videoPath);
            event.dataTransfer.effectAllowed = 'copy';
        }
    }
};

// Export for global access
window.VideoLibrary = VideoLibrary;
