// Looking around: one finger or the mouse drags, two fingers or the wheel zoom, and a double tap is a double click.
const TAP = { time: 300, slip: 12, apart: 40 }; // milliseconds, and pixels within one tap and between two

/** drag(dx, dy) in pixels; zoom(factor), above 1 is further away; twice() on a double tap. */
export function gestures(element, { drag, zoom, twice = () => {} }) {
  const fingers = new Map();
  const apart = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  let down = null, tapped = null;

  element.addEventListener('pointerdown', (e) => {
    element.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, e);
    down = fingers.size === 1 ? e : null;
  });
  element.addEventListener('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) return;
    const other = [...fingers.values()].find((finger) => finger.pointerId !== e.pointerId);
    if (other) zoom(apart(last, other) / Math.max(apart(e, other), 1));
    else drag(e.clientX - last.clientX, e.clientY - last.clientY);
    fingers.set(e.pointerId, e);
  });
  element.addEventListener('pointerup', (e) => {
    fingers.delete(e.pointerId);
    if (!down || e.timeStamp - down.timeStamp > TAP.time || apart(e, down) > TAP.slip) return;
    const again = tapped && down.timeStamp - tapped.timeStamp < TAP.time && apart(e, tapped) < TAP.apart;
    tapped = again ? null : e;
    if (again) twice();
  });
  element.addEventListener('pointercancel', (e) => fingers.delete(e.pointerId));
  element.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
}
