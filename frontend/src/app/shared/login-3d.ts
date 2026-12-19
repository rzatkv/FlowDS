import {
  AfterViewInit, Component, ElementRef, OnDestroy, ViewChild,
} from '@angular/core';

/**
 * Three.js 3D backdrop for the login hero (spec: «انیمیشن سه‌بعدی و
 * زیباسازی هر جا که کندی ایجاد نمی‌کند»). Loaded lazily so Three.js
 * stays out of the initial bundle; renders one wireframe torus knot
 * plus a particle field in the active theme accent, pauses when the
 * tab is hidden, and does not animate at all for reduced-motion users.
 */
@Component({
  selector: 'app-login-3d',
  standalone: true,
  template: '<canvas #canvas aria-hidden="true"></canvas>',
  styles: [`
    :host{position:absolute;inset:0;display:block;overflow:hidden;pointer-events:none}
    canvas{width:100%;height:100%;display:block;opacity:.55}
  `],
})
export class Login3d implements AfterViewInit, OnDestroy {
  @ViewChild('canvas', { static: true }) canvas!: ElementRef<HTMLCanvasElement>;
  private cleanup: (() => void) | null = null;
  private destroyed = false;

  async ngAfterViewInit(): Promise<void> {
    const THREE = await import('three');
    if (this.destroyed) return;
    const el = this.canvas.nativeElement;
    const host = el.parentElement;
    if (!host) return;

    const accent = getComputedStyle(document.documentElement)
      .getPropertyValue('--accent').trim() || '#6D5DF6';
    const renderer = new THREE.WebGLRenderer({ canvas: el, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.z = 7;

    const knot = new THREE.Mesh(
      new THREE.TorusKnotGeometry(1.55, 0.42, 140, 18),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(accent), wireframe: true, transparent: true, opacity: 0.5,
      }),
    );
    scene.add(knot);

    const particleCount = 420;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 11;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 7;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 4 - 1;
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particles = new THREE.Points(particleGeometry, new THREE.PointsMaterial({
      color: new THREE.Color(accent), size: 0.035, transparent: true, opacity: 0.65,
    }));
    scene.add(particles);

    const resize = (): void => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let running = false;
    const tick = (t: number): void => {
      if (!running) return;
      knot.rotation.x = t * 0.00012;
      knot.rotation.y = t * 0.00018;
      particles.rotation.y = t * 0.00003;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    const start = (): void => {
      if (running || reduced) return;
      running = true;
      raf = requestAnimationFrame(tick);
    };
    const stop = (): void => {
      running = false;
      cancelAnimationFrame(raf);
    };
    const onVisibility = (): void => { if (document.hidden) stop(); else start(); };
    document.addEventListener('visibilitychange', onVisibility);
    if (reduced) {
      renderer.render(scene, camera); // one static frame, no motion
    } else {
      start();
    }

    this.cleanup = () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      observer.disconnect();
      knot.geometry.dispose();
      (knot.material as InstanceType<typeof THREE.MeshBasicMaterial>).dispose();
      particleGeometry.dispose();
      (particles.material as InstanceType<typeof THREE.PointsMaterial>).dispose();
      renderer.dispose();
    };
    if (this.destroyed) this.cleanup();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.cleanup?.();
    this.cleanup = null;
  }
}
