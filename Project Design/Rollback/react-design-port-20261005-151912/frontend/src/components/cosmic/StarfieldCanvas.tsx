import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

/* ── Starfield Canvas ────────────────────────────────────────────────
   Three.js starfield background for the Cosmic workspace.
   15,000 stars with subtle parallax camera movement.
   Matches the design file's cosmic background.
   ────────────────────────────────────────────────────────────────── */

interface StarfieldCanvasProps {
  focalLength?: number;
  isPlaying?: boolean;
  currentTime?: number;
}

export const StarfieldCanvas: React.FC<StarfieldCanvasProps> = ({ focalLength = 50, isPlaying = false, currentTime = 0 }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const starsRef = useRef<THREE.Points | null>(null);
  const frameRef = useRef<number>(0);
  const mouseRef = useRef({ x: 0, y: 0 });

  // Convert focal length to FOV (35mm equivalent standard)
  const focalToFov = (focal: number): number => {
    // Standard full-frame sensor diagonal = 43.3mm
    // FOV = 2 * atan(sensor_diagonal / (2 * focal_length))
    return 2 * Math.atan(43.3 / (2 * focal)) * (180 / Math.PI);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Renderer
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 0);
    rendererRef.current = renderer;

    // Scene
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // Camera (initial FOV from focal length)
    const camera = new THREE.PerspectiveCamera(
      focalToFov(focalLength),
      window.innerWidth / window.innerHeight,
      1,
      20000
    );
    camera.position.z = 1000;
    cameraRef.current = camera;

    // Stars
    const starCount = 15000;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const sizes = new Float32Array(starCount);

    for (let i = 0; i < starCount; i++) {
      const i3 = i * 3;
      // Distribute stars in a large sphere
      const radius = 5000 + Math.random() * 5000;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      positions[i3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i3 + 2] = radius * Math.cos(phi);

      // Star colors: mostly white with some blue/purple tints
      const colorRoll = Math.random();
      if (colorRoll < 0.7) {
        // White
        colors[i3] = 0.9 + Math.random() * 0.1;
        colors[i3 + 1] = 0.9 + Math.random() * 0.1;
        colors[i3 + 2] = 0.9 + Math.random() * 0.1;
      } else if (colorRoll < 0.85) {
        // Blue tint
        colors[i3] = 0.5 + Math.random() * 0.2;
        colors[i3 + 1] = 0.6 + Math.random() * 0.2;
        colors[i3 + 2] = 1.0;
      } else {
        // Purple/pink tint
        colors[i3] = 0.8 + Math.random() * 0.2;
        colors[i3 + 1] = 0.4 + Math.random() * 0.2;
        colors[i3 + 2] = 0.9 + Math.random() * 0.1;
      }

      sizes[i] = 1 + Math.random() * 3;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

    const material = new THREE.PointsMaterial({
      size: 2,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      sizeAttenuation: true,
    });

    const stars = new THREE.Points(geometry, material);
    scene.add(stars);
    starsRef.current = stars;

    // Mouse parallax
    const handleMouseMove = (e: MouseEvent) => {
      mouseRef.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      mouseRef.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('mousemove', handleMouseMove);

    // Resize
    const handleResize = () => {
      if (cameraRef.current) {
        cameraRef.current.aspect = window.innerWidth / window.innerHeight;
        cameraRef.current.updateProjectionMatrix();
      }
      if (rendererRef.current) {
        rendererRef.current.setSize(window.innerWidth, window.innerHeight);
      }
    };
    window.addEventListener('resize', handleResize);

    // Animation loop
    const animate = () => {
      frameRef.current = requestAnimationFrame(animate);

      // Update FOV based on focal length (camera zoom effect)
      if (cameraRef.current) {
        const targetFov = focalToFov(focalLength);
        cameraRef.current.fov += (targetFov - cameraRef.current.fov) * 0.05;
        cameraRef.current.updateProjectionMatrix();

        // Subtle camera parallax
        cameraRef.current.position.x += (mouseRef.current.x * 50 - cameraRef.current.position.x) * 0.02;
        cameraRef.current.position.y += (-mouseRef.current.y * 50 - cameraRef.current.position.y) * 0.02;
        cameraRef.current.lookAt(0, 0, 0);
      }

      // Slow star rotation (faster when playing)
      if (starsRef.current) {
        const speed = isPlaying ? 0.0003 : 0.0001;
        starsRef.current.rotation.y += speed;
        starsRef.current.rotation.x += speed * 0.5;
      }

      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(frameRef.current);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
      geometry.dispose();
      material.dispose();
    };
  }, [focalLength, isPlaying, currentTime]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 0, opacity: 0.6 }}
    />
  );
};
