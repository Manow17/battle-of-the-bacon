// A thumb stick. Put a thumb down anywhere in its corner of the screen and the stick comes to it.
export class Stick {
  /** zone: the corner; inside it the base, and inside that the knob. */
  constructor(zone) {
    this.base = zone.firstElementChild;
    this.knob = this.base.firstElementChild;
    this.release();
    zone.addEventListener('pointerdown', (e) => {
      if (this.thumb !== null) return;
      const { left, top, width } = this.base.getBoundingClientRect(), r = width / 2, near = Math.hypot(e.clientX - left - r, e.clientY - top - r) < r;
      this.thumb = e.pointerId;
      this.centre = near ? { x: left + r, y: top + r } : { x: Math.max(e.clientX, r), y: Math.min(e.clientY, innerHeight - r) };
      this.base.style.translate = `${this.centre.x - left - r}px ${this.centre.y - top - r}px`;
      zone.setPointerCapture(e.pointerId);
      this.steer(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.thumb) this.steer(e); });
    for (const type of ['pointerup', 'pointercancel']) zone.addEventListener(type, (e) => { if (e.pointerId === this.thumb) this.release(); });
  }

  steer({ clientX, clientY }) {
    const r = this.base.offsetWidth / 2, x = (clientX - this.centre.x) / r, y = (clientY - this.centre.y) / r, long = Math.max(1, Math.hypot(x, y));
    this.x = x / long;
    this.y = -y / long;
    this.knob.style.translate = `${this.x * r * 0.6}px ${-this.y * r * 0.6}px`;
  }

  /** Let go. x is right, y is away, and together they are never longer than 1. */
  release() {
    Object.assign(this, { x: 0, y: 0, thumb: null });
    this.base.style.translate = this.knob.style.translate = '';
  }
}
