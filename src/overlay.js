const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
const scene = new DogScene(ctx);
let next = null, down = false;
const fit = () => { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; canvas.style.width = innerWidth + 'px'; canvas.style.height = innerHeight + 'px'; };
addEventListener('resize', fit); fit();
window.dog.onFrame(v => {
  if (!next) requestAnimationFrame(() => {
    const f = next; next = null;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    const k = devicePixelRatio * f.size; ctx.setTransform(k, 0, 0, k, 0, 0);
    scene.frame(f);
  });
  next = v;
  canvas.style.cursor = down ? 'grabbing' : v.over === 'squirrel' ? 'crosshair' : 'grab';
});
// The window ignores the mouse except over the ring, the dog and the squirrel; see tick() in main.js.
canvas.addEventListener('contextmenu', e => { e.preventDefault(); window.dog.menu(); });   // right-click, or ctrl+click on a Mac
canvas.addEventListener('pointerdown', e => { if (e.button || e.ctrlKey) return; canvas.setPointerCapture(e.pointerId); down = true; window.dog.press(); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, () => { down = false; window.dog.release(); });
