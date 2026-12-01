import type { CarInput } from '@turbo/shared';

/** Keyboard + Gamepad API input sampler. */
export class InputManager {
  private keys = new Set<string>();
  private onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const down = e.type === 'keydown';
    if (down) this.keys.add(e.code); else this.keys.delete(e.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (down && e.code === 'Escape') this.onPause?.();
  };
  private blur = () => this.keys.clear();
  onPause: (() => void) | null = null;
  private padPausePrev = false;
  private steerSmooth = 0;
  touch = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false, use: false, respawn: false };

  attach() {
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.blur);
  }
  detach() {
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.blur);
    this.keys.clear();
  }

  private k(...codes: string[]) { return codes.some((c) => this.keys.has(c)); }

  sample(dt: number): CarInput {
    let throttle = this.k('KeyW', 'ArrowUp') ? 1 : 0;
    let brake = this.k('KeyS', 'ArrowDown') ? 1 : 0;
    let steerRaw = (this.k('KeyD', 'ArrowRight') ? 1 : 0) - (this.k('KeyA', 'ArrowLeft') ? 1 : 0);
    let drift = this.k('Space');
    let nitro = this.k('ShiftLeft', 'ShiftRight');
    let usePowerup = this.k('KeyE');
    let respawn = this.k('KeyR');
    // keyboard steering ramps for finer control
    this.steerSmooth += (steerRaw - this.steerSmooth) * Math.min(1, dt * (steerRaw === 0 ? 14 : 9));
    if (steerRaw !== 0 && Math.sign(steerRaw) !== Math.sign(this.steerSmooth)) this.steerSmooth = steerRaw * 0.3;
    let steer = this.steerSmooth;
    // gamepad
    const pads = navigator.getGamepads?.() ?? [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const ax = gp.axes[0] ?? 0;
      if (Math.abs(ax) > 0.12) steer = Math.sign(ax) * Math.min(1, (Math.abs(ax) - 0.12) / 0.88);
      const rt = gp.buttons[7]?.value ?? 0, lt = gp.buttons[6]?.value ?? 0;
      if (rt > 0.05 || gp.buttons[0]?.pressed) throttle = Math.max(throttle, gp.buttons[0]?.pressed ? 1 : rt);
      if (lt > 0.05) brake = Math.max(brake, lt);
      if (gp.buttons[2]?.pressed || gp.buttons[5]?.pressed) drift = true;
      if (gp.buttons[1]?.pressed || gp.buttons[4]?.pressed) nitro = true;
      if (gp.buttons[3]?.pressed) usePowerup = true;
      if (gp.buttons[8]?.pressed) respawn = true;
      const pause = !!gp.buttons[9]?.pressed;
      if (pause && !this.padPausePrev) this.onPause?.();
      this.padPausePrev = pause;
      break;
    }
    const t = this.touch;
    if (t.throttle) throttle = Math.max(throttle, t.throttle);
    if (t.brake) brake = Math.max(brake, t.brake);
    if (t.steer) steer = t.steer;
    return {
      throttle, brake, steer: Math.max(-1, Math.min(1, steer)),
      drift: drift || t.drift, nitro: nitro || t.nitro, usePowerup: usePowerup || t.use, respawn: respawn || t.respawn,
    };
  }
}
