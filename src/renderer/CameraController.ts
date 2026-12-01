import type { Container } from 'pixi.js';

/**
 * Trauma-based screen shake & 50ms hitstop controller for the WebGL battlefield.
 */
export class CameraController {
  private trauma = 0;
  private hitstopMs = 0;
  private elapsed = 0;

  public addTrauma(amount: number, hitstopMs = 0): void {
    this.trauma = Math.min(1, this.trauma + amount);
    if (hitstopMs > this.hitstopMs) {
      this.hitstopMs = hitstopMs;
    }
  }

  public isHitstopped(): boolean {
    return this.hitstopMs > 0;
  }

  /**
   * Advances hitstop & trauma decay and applies shake offset to `target`.
   * Returns `true` if the simulation tick should be frozen (during hitstop).
   */
  public update(deltaMs: number, target: Container): boolean {
    if (this.hitstopMs > 0) {
      this.hitstopMs = Math.max(0, this.hitstopMs - deltaMs);
      return true;
    }

    this.elapsed += deltaMs * 0.04;
    if (this.trauma > 0.001) {
      const shake = this.trauma * this.trauma;
      const maxOffset = 10;
      const maxRot = 0.012;
      target.x = Math.sin(this.elapsed * 3.7) * maxOffset * shake;
      target.y = Math.cos(this.elapsed * 4.9) * maxOffset * shake;
      target.rotation = Math.sin(this.elapsed * 2.9) * maxRot * shake;
      this.trauma = Math.max(0, this.trauma - deltaMs * 0.0022);
    } else {
      this.trauma = 0;
      target.x = 0;
      target.y = 0;
      target.rotation = 0;
    }

    return false;
  }

  public reset(target: Container): void {
    this.trauma = 0;
    this.hitstopMs = 0;
    target.x = 0;
    target.y = 0;
    target.rotation = 0;
  }
}
