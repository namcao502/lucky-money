import { Injectable } from '@angular/core';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  rotation: number;
  rotationSpeed: number;
  life: number;
  type: 'confetti' | 'spark' | 'trail' | 'willow' | 'ring';
  /** For willow: tail length. For ring: radius at spawn. */
  extra?: number;
}

interface Rocket {
  x: number;
  y: number;
  targetY: number;
  vy: number;
  color: string;
  life: number;
}

const COLORS = [
  '#FFD700', '#FF6347', '#FF4500', '#FFA500', '#FFEC8B', '#FF0000', '#FFB6C1', '#FFF',
  '#00BFFF', '#7B68EE', '#32CD32', '#FF1493', '#FFD700', '#E6E6FA',
];

@Injectable({ providedIn: 'root' })
export class ConfettiService {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private particles: Particle[] = [];
  private rockets: Rocket[] = [];
  private running = false;
  private looping = false;
  private loopTimer: ReturnType<typeof setTimeout> | null = null;
  private audioContext: AudioContext | null = null;
  /** When true, no new waves are scheduled and animation can pause (e.g. tab hidden). */
  private ambientPaused = false;
  private visibilityBound = false;

  burst(x: number, y: number): void {
    this.createCanvas();
    this.ensureAudioContext();
    this.playExplosionSound(0.35);
    this.spawnBurst(x, y, 50);
    this.spawnRing(x, y);
    this.spawnWillow(x, y, 12);

    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < 6; i++) {
      setTimeout(() => this.launchRocket(w, h), i * 150);
    }

    this.looping = true;
    this.scheduleNextWave();
    this.startAnimation();
  }

  /** Start ambient fireworks (rockets only, no initial burst). Call stop() when leaving the page. */
  startAmbientFireworks(): void {
    this.createCanvas();
    this.ensureAudioContext();
    this.setupVisibilityListener();
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.looping = true;
    this.ambientPaused = false;
    for (let i = 0; i < 6; i++) {
      setTimeout(() => this.launchRocket(w, h), i * 400);
    }
    this.scheduleNextWave();
    this.startAnimation();
  }

  private setupVisibilityListener(): void {
    if (this.visibilityBound || typeof document.hidden === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', () => this.onVisibilityChange());
  }

  private onVisibilityChange(): void {
    if (document.hidden) {
      this.ambientPaused = true;
      if (this.loopTimer) {
        clearTimeout(this.loopTimer);
        this.loopTimer = null;
      }
      // Keep animation running; browser will throttle rAF when tab is in background
    } else {
      this.ambientPaused = false;
      if (this.looping) {
        this.scheduleNextWave();
      }
    }
  }

  stop(): void {
    this.looping = false;
    if (this.loopTimer) {
      clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
  }

  private scheduleNextWave(): void {
    if (!this.looping || this.ambientPaused) return;

    this.loopTimer = setTimeout(() => {
      if (!this.looping || this.ambientPaused) return;

      const w = window.innerWidth;
      const h = window.innerHeight;
      const count = 4 + Math.floor(Math.random() * 5);
      for (let i = 0; i < count; i++) {
        setTimeout(() => this.launchRocket(w, h), i * 120);
      }

      this.scheduleNextWave();
    }, 1200 + Math.random() * 600);
  }

  private launchRocket(w: number, h: number): void {
    this.rockets.push({
      x: Math.random() * w,
      y: window.innerHeight + 10,
      targetY: 40 + Math.random() * (h * 0.65),
      vy: -15 - Math.random() * 6,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      life: 1,
    });
  }

  private spawnBurst(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
      const speed = 3 + Math.random() * 10;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        size: 3 + Math.random() * 5,
        rotation: Math.random() * 360,
        rotationSpeed: (Math.random() - 0.5) * 12,
        life: 1,
        type: 'confetti',
      });
    }

    for (let i = 0; i < 28; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1 + Math.random() * 10;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3,
        color: '#FFF',
        size: 1 + Math.random() * 2,
        rotation: 0,
        rotationSpeed: 0,
        life: 0.8,
        type: 'spark',
      });
    }
  }

  /** Expanding ring effect at explosion point. */
  private spawnRing(cx: number, cy: number): void {
    const segments = 24;
    const speed = 4 + Math.random() * 4;
    for (let i = 0; i < segments; i++) {
      const angle = (Math.PI * 2 * i) / segments + Math.random() * 0.1;
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color,
        size: 2 + Math.random() * 3,
        rotation: 0,
        rotationSpeed: 0,
        life: 1,
        type: 'ring',
        extra: 0,
      });
    }
  }

  /** Long falling willow / palm-style trails. */
  private spawnWillow(cx: number, cy: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 6;
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1,
        color,
        size: 1.5 + Math.random() * 1.5,
        rotation: (angle * 180) / Math.PI,
        rotationSpeed: (Math.random() - 0.5) * 4,
        life: 1,
        type: 'willow',
        extra: 8 + Math.random() * 12,
      });
    }
  }

  private createCanvas(): void {
    if (this.canvas) return;
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText =
      'position:fixed;top:0;left:0;width:100vw;height:100vh;pointer-events:none;z-index:10001';
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    document.body.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const onResize = () => {
      if (this.canvas) {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
      }
    };
    window.addEventListener('resize', onResize);
  }

  private removeCanvas(): void {
    if (this.canvas) {
      this.canvas.remove();
      this.canvas = null;
      this.ctx = null;
    }
  }

  private ensureAudioContext(): void {
    if (this.audioContext) return;
    try {
      this.audioContext = new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    } catch {
      this.audioContext = null;
    }
  }

  /** Play a short firework explosion sound (Web Audio API): boom + crackle. */
  private playExplosionSound(durationSec: number): void {
    const ctx = this.audioContext;
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') ctx.resume();
      const now = ctx.currentTime;

      // --- Low "boom" thump: very fast attack, quick decay ---
      const boomGain = ctx.createGain();
      boomGain.gain.setValueAtTime(0.5, now);
      boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      boomGain.connect(ctx.destination);

      const boom = ctx.createOscillator();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(55 + Math.random() * 25, now);
      boom.frequency.exponentialRampToValueAtTime(30, now + 0.08);
      boom.connect(boomGain);
      boom.start(now);
      boom.stop(now + 0.15);

      // --- Bright crackle (main "firework" character): noise with sharp decay ---
      const crackleLen = Math.min(0.25, durationSec);
      const bufferSize = Math.ceil(ctx.sampleRate * crackleLen);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      const decaySamples = ctx.sampleRate * 0.04;
      for (let i = 0; i < bufferSize; i++) {
        const decay = Math.exp(-i / decaySamples);
        data[i] = (Math.random() * 2 - 1) * decay;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const crackleGain = ctx.createGain();
      crackleGain.gain.setValueAtTime(0.28, now);
      crackleGain.gain.exponentialRampToValueAtTime(0.001, now + crackleLen * 0.5);
      noise.connect(crackleGain);
      crackleGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + crackleLen);

      // --- Optional high "pop" transient for extra punch ---
      const popGain = ctx.createGain();
      popGain.gain.setValueAtTime(0.15, now);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.02);
      popGain.connect(ctx.destination);
      const pop = ctx.createOscillator();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(180 + Math.random() * 120, now);
      pop.frequency.exponentialRampToValueAtTime(60, now + 0.015);
      pop.connect(popGain);
      pop.start(now);
      pop.stop(now + 0.025);
    } catch {
      // Ignore audio errors (e.g. autoplay policy)
    }
  }

  private startAnimation(): void {
    if (this.running) return;
    this.running = true;
    this.tick();
  }

  private tick(): void {
    if (!this.ctx || !this.canvas) {
      this.running = false;
      return;
    }

    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;

    ctx.clearRect(0, 0, cw, ch);

    // Update rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];

      // Trail
      this.particles.push({
        x: r.x + (Math.random() - 0.5) * 4,
        y: r.y,
        vx: (Math.random() - 0.5) * 0.5,
        vy: 1 + Math.random(),
        color: r.color,
        size: 2 + Math.random() * 2,
        rotation: 0, rotationSpeed: 0,
        life: 0.5,
        type: 'trail',
      });

      r.y += r.vy;
      r.vy += 0.15;

      // Draw rocket
      ctx.beginPath();
      ctx.arc(r.x, r.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = r.color;
      ctx.fill();

      // Explode
      if (r.y <= r.targetY) {
        this.playExplosionSound(0.25 + Math.random() * 0.15);
        this.spawnBurst(r.x, r.y, 45);
        this.spawnRing(r.x, r.y);
        if (Math.random() < 0.25) this.spawnWillow(r.x, r.y, 10);
        this.rockets.splice(i, 1);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      const isTrail = p.type === 'trail';
      const isWillow = p.type === 'willow';
      const isRing = p.type === 'ring';
      p.vy += isTrail ? 0.05 : isWillow ? 0.08 : 0.12;
      p.vx *= isWillow ? 0.98 : 0.99;
      p.life -= p.type === 'spark' ? 0.03 : isTrail ? 0.04 : isRing ? 0.018 : isWillow ? 0.008 : 0.013;
      p.rotation += p.rotationSpeed;

      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.globalAlpha = p.life;

      if (p.type === 'spark') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 6;
        ctx.fill();
      } else if (p.type === 'trail') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * p.life, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      } else if (p.type === 'ring') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 4;
        ctx.fill();
      } else if (p.type === 'willow') {
        const tail = (p.extra ?? 10) * p.life;
        const backX = -p.vx * 0.8 * (tail / 8);
        const backY = -p.vy * 0.8 * (tail / 8);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 3;
        ctx.beginPath();
        ctx.moveTo(backX, backY);
        ctx.lineTo(0, 0);
        ctx.stroke();
      } else {
        ctx.rotate((p.rotation * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      }

      ctx.restore();
    }

    // Keep running if looping or still has stuff to draw (browser throttles rAF when tab hidden)
    const hasWork = this.looping || this.particles.length > 0 || this.rockets.length > 0;
    if (hasWork) {
      requestAnimationFrame(() => this.tick());
    } else {
      this.running = false;
      this.removeCanvas();
    }
  }
}
