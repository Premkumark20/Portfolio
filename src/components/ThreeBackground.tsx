import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { useDevicePerformance } from "@/hooks/useDevicePerformance";
import { PERFORMANCE_PROFILES } from "@/utils/performanceConfig";

const MAX_PARTICLES = PERFORMANCE_PROFILES.high.particleCount;

const ThreeBackground: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const { config, tier, isTouchDevice, prefersReducedMotion } = useDevicePerformance();

  const configRef = useRef(config);
  configRef.current = config;

  const isTouchRef = useRef(isTouchDevice);
  isTouchRef.current = isTouchDevice;

  // Refs to dynamically adapt existing WebGL scene without recreating WebGLRenderer
  const sceneControlRef = useRef<{
    renderer: THREE.WebGLRenderer;
    particleGeometry: THREE.BufferGeometry;
    shapes: THREE.Mesh[];
    spheresGroup: THREE.Group;
    blueLight: THREE.PointLight;
    purpleLight: THREE.PointLight;
  } | null>(null);

  useEffect(() => {
    const ctrl = sceneControlRef.current;
    if (!ctrl) return;
    ctrl.particleGeometry.setDrawRange(0, config.particleCount);
    ctrl.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, config.pixelRatio));
    ctrl.spheresGroup.visible = config.shapeCount > 0;
    ctrl.shapes.forEach((shape, idx) => {
      shape.visible = idx < config.shapeCount;
    });
    ctrl.blueLight.visible = config.shapeCount > 0;
    ctrl.purpleLight.visible = config.shapeCount > 0;
  }, [config.particleCount, config.pixelRatio, config.shapeCount]);

  useEffect(() => {
    const mount = mountRef.current;
    const container = containerRef.current;
    if (!mount || !container || !config.enableWebGL) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: tier === "high",
        powerPreference: tier === "low" ? "low-power" : "high-performance",
      });
    } catch {
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    camera.position.z = 20;

    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, configRef.current.pixelRatio));
    mount.appendChild(renderer.domElement);

    // Pre-allocate max BufferGeometry once and adjust draw range dynamically per profile
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(MAX_PARTICLES * 3);
    const colors = new Float32Array(MAX_PARTICLES * 3);
    const sizes = new Float32Array(MAX_PARTICLES);

    const color1 = new THREE.Color("#3B82F6");
    const color2 = new THREE.Color("#06B6D4");
    const color3 = new THREE.Color("#8B5CF6");

    for (let i = 0; i < MAX_PARTICLES; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 70;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 70;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 50;

      const mixColor = Math.random() > 0.5 ? (Math.random() > 0.5 ? color1 : color2) : color3;
      colors[i * 3] = mixColor.r;
      colors[i * 3 + 1] = mixColor.g;
      colors[i * 3 + 2] = mixColor.b;

      sizes[i] = Math.random() * 2.5 + 0.5;
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    geometry.setDrawRange(0, configRef.current.particleCount);

    const particleMaterial = new THREE.PointsMaterial({
      size: 0.15,
      vertexColors: true,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
    });

    const particleSystem = new THREE.Points(geometry, particleMaterial);
    scene.add(particleSystem);

    // Reusable 3D geometries & materials
    const spheresGroup = new THREE.Group();
    const sphereGeom = new THREE.SphereGeometry(1.2, 20, 20);
    const torusGeom = new THREE.TorusGeometry(2, 0.4, 10, 32);
    const octaGeom = new THREE.OctahedronGeometry(1.5, 1);

    const materials = [
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#3B82F6"),
        metalness: 0.2,
        roughness: 0.1,
        transparent: true,
        opacity: 0.4,
      }),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#8B5CF6"),
        metalness: 0.3,
        roughness: 0.15,
        transparent: true,
        opacity: 0.35,
      }),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#06B6D4"),
        metalness: 0.2,
        roughness: 0.1,
        transparent: true,
        opacity: 0.35,
      }),
    ];

    const shapes: THREE.Mesh[] = [];
    const shapeConfigs = [
      { geom: sphereGeom, mat: materials[0], pos: [-12, 6, -5] },
      { geom: torusGeom, mat: materials[1], pos: [14, -4, -8] },
      { geom: octaGeom, mat: materials[2], pos: [-10, -8, -6] },
      { geom: sphereGeom, mat: materials[1], pos: [10, 8, -10] },
      { geom: octaGeom, mat: materials[0], pos: [16, 2, -12] },
      { geom: torusGeom, mat: materials[2], pos: [-14, 2, -14] },
    ];

    shapeConfigs.forEach((cfg, idx) => {
      const mesh = new THREE.Mesh(cfg.geom, cfg.mat);
      mesh.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      mesh.visible = idx < configRef.current.shapeCount;
      spheresGroup.add(mesh);
      shapes.push(mesh);
    });
    spheresGroup.visible = configRef.current.shapeCount > 0;
    scene.add(spheresGroup);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const blueLight = new THREE.PointLight(0x3b82f6, 4, 50);
    blueLight.position.set(10, 10, 10);
    blueLight.visible = configRef.current.shapeCount > 0;
    scene.add(blueLight);

    const purpleLight = new THREE.PointLight(0x8b5cf6, 4, 50);
    purpleLight.position.set(-10, -10, 10);
    purpleLight.visible = configRef.current.shapeCount > 0;
    scene.add(purpleLight);

    sceneControlRef.current = {
      renderer,
      particleGeometry: geometry,
      shapes,
      spheresGroup,
      blueLight,
      purpleLight,
    };

    let mouseX = 0;
    let mouseY = 0;
    let targetX = 0;
    let targetY = 0;
    let scrollY = window.scrollY;
    let targetScrollY = window.scrollY;

    const handleMouseMove = (event: MouseEvent) => {
      if (isTouchRef.current) return;
      mouseX = (event.clientX / window.innerWidth - 0.5) * 2;
      mouseY = -(event.clientY / window.innerHeight - 0.5) * 2;
    };

    const handleScroll = () => {
      scrollY = window.scrollY;
    };

    if (!isTouchRef.current) {
      window.addEventListener("mousemove", handleMouseMove, { passive: true });
    }
    window.addEventListener("scroll", handleScroll, { passive: true });

    let resizeTimer: number | null = null;
    const handleResize = () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, configRef.current.pixelRatio));
      }, 120);
    };
    window.addEventListener("resize", handleResize, { passive: true });

    let animationFrameId = 0;
    let isTabVisible = document.visibilityState === "visible";
    let isInViewport = true;
    let isRunning = false;
    const startTime = performance.now();
    let lastRenderTime = 0;

    const animate = (now: number) => {
      if (!isTabVisible || !isInViewport) {
        isRunning = false;
        return;
      }

      animationFrameId = requestAnimationFrame(animate);

      const minInterval = 1000 / Math.max(15, configRef.current.targetFps);
      if (now - lastRenderTime < minInterval - 1) {
        return;
      }
      lastRenderTime = now;

      const elapsedTime = (now - startTime) / 1000;

      if (!isTouchRef.current) {
        targetX += (mouseX - targetX) * 0.1;
        targetY += (mouseY - targetY) * 0.1;
      }
      targetScrollY += (scrollY - targetScrollY) * 0.15;

      const scrollFactor = targetScrollY * 0.005;

      camera.position.y = -scrollFactor * 1.5;
      camera.rotation.x = scrollFactor * 0.03;

      particleSystem.rotation.y = elapsedTime * 0.02 + targetX * 0.3 + scrollFactor * 0.2;
      particleSystem.rotation.x = elapsedTime * 0.01 + targetY * 0.3;
      particleSystem.rotation.z = scrollFactor * 0.15;

      const activeShapeCount = configRef.current.shapeCount;
      if (activeShapeCount > 0) {
        for (let idx = 0; idx < shapes.length; idx++) {
          if (idx >= activeShapeCount) continue;
          const shape = shapes[idx];
          shape.rotation.x += 0.005 * (idx + 1);
          shape.rotation.y += 0.007 * (idx + 1);
          shape.position.y += Math.sin(elapsedTime * 0.8 + idx) * 0.008;
        }
        spheresGroup.rotation.y = targetX * 0.2 + scrollFactor * 0.1;
        spheresGroup.rotation.x = -targetY * 0.2;
        spheresGroup.rotation.z = scrollFactor * 0.05;
      }

      renderer.render(scene, camera);
    };

    const syncLoop = () => {
      if (isTabVisible && isInViewport) {
        if (!isRunning) {
          isRunning = true;
          lastRenderTime = 0;
          animationFrameId = requestAnimationFrame(animate);
        }
      } else if (isRunning) {
        isRunning = false;
        cancelAnimationFrame(animationFrameId);
      }
    };

    const handleVisibilityChange = () => {
      isTabVisible = document.visibilityState === "visible";
      syncLoop();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          isInViewport = entries[0]?.isIntersecting ?? true;
          syncLoop();
        },
        { threshold: 0 }
      );
      observer.observe(container);
    }

    syncLoop();

    return () => {
      isRunning = false;
      cancelAnimationFrame(animationFrameId);
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      observer?.disconnect();

      sceneControlRef.current = null;
      geometry.dispose();
      particleMaterial.dispose();
      sphereGeom.dispose();
      torusGeom.dispose();
      octaGeom.dispose();
      materials.forEach((m) => m.dispose());

      if (mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
    // Only re-initialize WebGL if enableWebGL toggles; tier changes are applied dynamically via sceneControlRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.enableWebGL]);

  return (
    <div ref={containerRef} className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
      {/* Three.js Canvas Container */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Aurora Ambient Glow Layer (adaptive blur & complexity) */}
      {config.enableAurora && !prefersReducedMotion && (
        <>
          <div
            className={`absolute -top-40 -left-40 w-96 h-96 bg-blue-600/15 rounded-full pointer-events-none ${
              config.enableBlur ? "blur-3xl animate-blob" : "blur-xl opacity-70"
            }`}
          />
          <div
            className={`absolute top-1/3 -right-40 w-[30rem] h-[30rem] bg-purple-600/15 rounded-full pointer-events-none ${
              config.enableBlur ? "blur-3xl animate-blob [animation-delay:4s]" : "blur-xl opacity-65"
            }`}
          />
          {config.enableBlur && (
            <div className="absolute -bottom-40 left-1/3 w-[28rem] h-[28rem] bg-cyan-500/15 rounded-full blur-3xl animate-blob [animation-delay:2s] pointer-events-none" />
          )}
        </>
      )}

      {/* Subtle Mesh Grid Overlay */}
      <div
        className="absolute inset-0 opacity-[0.03] pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(circle at 1px 1px, rgba(255, 255, 255, 0.4) 1px, transparent 0)`,
          backgroundSize: "40px 40px",
        }}
      />
    </div>
  );
};

export default ThreeBackground;
