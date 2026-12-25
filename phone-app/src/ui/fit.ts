// The phone mockup is always drawn at 396 x 840, then the whole phone is scaled to fit the space there is. Nothing has to be scrolled to see it.
const W = 396, H = 840
const set = (k: string, v: number) => document.documentElement.style.setProperty(k, String(Math.max(0.2, Math.min(1, v))))

/** One phone on its own page, under the switch. */
function solo() {
  const root = document.documentElement
  set('--fit', Math.min((root.clientHeight - 24 - 46 - 12) / H, (root.clientWidth - 24) / W))
}
solo()
addEventListener('resize', solo)

/** One or two phones inside the demo stage: measures the room that is really left. */
export function fitStage(stage: HTMLElement, phones: 1 | 2, captions: boolean) {
  const room = () => {
    const w = stage.clientWidth - 32, h = stage.clientHeight - 24 - 46 - 12 - (captions ? 28 : 0)
    set('--fit-pair', Math.min(h / H, (w - (phones - 1) * 28) / phones / W))
  }
  room()
  const o = new ResizeObserver(room); o.observe(stage)
  return () => o.disconnect()
}
