"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"

const LANE = 30

type Sample = { y: number; length: number }
type Stop = { x: number; y: number; bottom: number; nextTop: number }

function sideX(index: number, width: number) {
  return index % 2 === 0 ? LANE : width - LANE
}

function lane(x: number, y0: number, y1: number, seed: number) {
  const span = y1 - y0
  if (span < 20) return ` L ${x.toFixed(1)} ${y1.toFixed(1)}`
  const count = Math.max(1, Math.round(span / 240))
  let d = ""
  let cursor = y0
  for (let index = 0; index < count; index += 1) {
    const next = index === count - 1 ? y1 : y0 + (span * (index + 1)) / count
    const bend = x + ((seed + index) % 2 === 0 ? 16 : -16)
    const dy = next - cursor
    d += ` C ${bend.toFixed(1)} ${(cursor + dy * 0.32).toFixed(1)} ${bend.toFixed(1)} ${(cursor + dy * 0.7).toFixed(1)} ${x.toFixed(1)} ${next.toFixed(1)}`
    cursor = next
  }
  return d
}

function sweep(x0: number, y0: number, x1: number, y1: number) {
  const dy = y1 - y0
  const midX = (x0 + x1) / 2
  const midY = y0 + dy * 0.58
  return (
    ` C ${x0.toFixed(1)} ${(y0 + dy * 0.42).toFixed(1)} ${(x0 + (midX - x0) * 0.25).toFixed(1)} ${(y0 + dy * 0.5).toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}` +
    ` S ${x1.toFixed(1)} ${(y1 - dy * 0.08).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`
  )
}

function cordPath(stops: Stop[]) {
  if (stops.length === 0) return ""
  const first = stops[0]
  let d = `M ${first.x} ${Math.max(0, first.y - 56)}`
  d += lane(first.x, Math.max(0, first.y - 56), first.y, 0)
  stops.forEach((stop, index) => {
    const next = stops[index + 1]
    if (!next) {
      d += lane(stop.x, stop.y, stop.bottom + 48, index)
      return
    }
    const laneEnd = Math.min(stop.bottom + 4, next.y - 28)
    if (laneEnd > stop.y + 12) d += lane(stop.x, stop.y, laneEnd, index + 1)
    const sweepEnd = Math.min(next.y - 8, Math.max(laneEnd + 20, stop.nextTop - 6))
    d += sweep(stop.x, Math.max(laneEnd, stop.y), next.x, sweepEnd)
    if (next.y > sweepEnd + 8) d += lane(next.x, sweepEnd, next.y, index + 2)
  })
  return d
}

function buildSamples(path: SVGPathElement) {
  const total = path.getTotalLength()
  const samples: Sample[] = []
  const step = 12
  for (let length = 0; length <= total; length += step) {
    samples.push({ y: path.getPointAtLength(length).y, length })
  }
  const end = path.getPointAtLength(total)
  if (samples[samples.length - 1]?.length !== total) samples.push({ y: end.y, length: total })
  return samples
}

function lengthAtY(samples: Sample[], y: number) {
  if (samples.length === 0) return 0
  if (y <= samples[0].y) return 0
  const last = samples[samples.length - 1]
  if (y >= last.y) return last.length
  let low = 0
  let high = samples.length - 1
  while (high - low > 1) {
    const mid = (low + high) >> 1
    if (samples[mid].y < y) low = mid
    else high = mid
  }
  const from = samples[low]
  const to = samples[high]
  const t = (y - from.y) / (to.y - from.y || 1)
  return from.length + (to.length - from.length) * t
}

export function HomepageJourney({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const pathRef = useRef<SVGPathElement>(null)
  const litRef = useRef<SVGPathElement>(null)
  const emberRef = useRef<SVGGElement>(null)
  const samplesRef = useRef<Sample[]>([])
  const paintRef = useRef<() => void>(() => {})
  const [route, setRoute] = useState({ d: "", width: 1, height: 1, stops: [] as Stop[] })

  useEffect(() => {
    const root = ref.current
    if (!root) return
    let frame = 0
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches

    const paint = () => {
      frame = 0
      const lit = litRef.current
      const guide = pathRef.current
      const ember = emberRef.current
      const samples = samplesRef.current
      if (!lit || !guide || samples.length === 0) return
      const total = samples[samples.length - 1].length
      const bounds = root.getBoundingClientRect()
      const y = reduced ? bounds.height : Math.max(0, Math.min(bounds.height, window.innerHeight * 0.62 - bounds.top))
      const drawn = reduced ? total : lengthAtY(samples, y)
      lit.setAttribute("stroke-dasharray", `${total} ${total}`)
      lit.setAttribute("stroke-dashoffset", String(total - drawn))
      const tip = guide.getPointAtLength(Math.min(total, Math.max(0, drawn)))
      if (ember) {
        ember.setAttribute("transform", `translate(${tip.x} ${tip.y})`)
        ember.setAttribute("opacity", !reduced && drawn > 8 && drawn < total - 6 ? "1" : "0")
      }
      root.querySelectorAll<SVGCircleElement>("[data-fuse-stop]").forEach((dot) => {
        const stop = Number(dot.dataset.fuseStop)
        dot.setAttribute("opacity", lengthAtY(samples, stop) <= drawn + 1 ? "1" : "0")
      })
    }

    paintRef.current = paint

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint)
    }

    const measure = () => {
      const bounds = root.getBoundingClientRect()
      const width = Math.max(1, Math.round(bounds.width))
      const sections = Array.from(root.querySelectorAll<HTMLElement>(":scope > .landing-section"))
      const stops = sections.flatMap((section, index) => {
        const title = section.querySelector("h2")
        if (!title) return []
        const titleBox = title.getBoundingClientRect()
        const sectionBox = section.getBoundingClientRect()
        const next = sections[index + 1]?.getBoundingClientRect()
        return [{
          x: sideX(index, width),
          y: Math.round(titleBox.top + titleBox.height / 2 - bounds.top),
          bottom: Math.round(sectionBox.bottom - bounds.top),
          nextTop: next ? Math.round(next.top - bounds.top) : Math.round(sectionBox.bottom - bounds.top + 80),
        }]
      })
      const d = cordPath(stops)
      const height = Math.max(1, Math.round(bounds.height))
      setRoute((prev) => (prev.d === d && prev.width === width && prev.height === height ? prev : { d, width, height, stops }))
      schedule()
    }

    const observer = new ResizeObserver(measure)
    observer.observe(root)
    root.querySelectorAll("section").forEach((section) => observer.observe(section))
    window.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])

  useEffect(() => {
    const guide = pathRef.current
    if (!guide || !route.d) return
    samplesRef.current = buildSamples(guide)
    paintRef.current()
  }, [route.d])

  return (
    <div className="homepage-fuse-track" ref={ref}>
      <svg className="homepage-fuse" viewBox={`0 0 ${route.width} ${route.height}`} preserveAspectRatio="none" aria-hidden="true">
        {route.d ? (
          <>
            <path ref={pathRef} d={route.d} fill="none" stroke="#3d5854" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="3 9" />
            <path ref={litRef} d={route.d} fill="none" stroke="#f5aa62" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            {route.stops.map((stop, index) => (
              <g key={`${index}-${stop.y}`}>
                <circle cx={stop.x} cy={stop.y} r="5.5" fill="#102a2c" stroke="#5d776f" strokeWidth="2" />
                <circle data-fuse-stop={stop.y} cx={stop.x} cy={stop.y} r="5.5" fill="#f5aa62" stroke="#eadcc0" strokeWidth="2" opacity="0" />
              </g>
            ))}
            <g ref={emberRef} opacity="0">
              <circle r="8" fill="#f5aa62" opacity="0.35" />
              <circle r="3.5" fill="#fff6e8" />
            </g>
          </>
        ) : null}
      </svg>
      {children}
    </div>
  )
}
