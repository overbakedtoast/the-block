import { useState, type KeyboardEvent } from 'react'
import './Gallery.css'

interface GalleryProps {
  images: readonly string[]
  /** Vehicle name, used in each photo's alt text. */
  name: string
}

/** Main photo with prev/next, thumbnails and arrow keys; stepping wraps around at either end. */
export default function Gallery({ images, name }: GalleryProps) {
  const [index, setIndex] = useState(0)
  const count = images.length
  const step = (delta: number) => setIndex((i) => (i + delta + count) % count)

  const onKeyDown = (event: KeyboardEvent) => {
    // Leave modified arrows (e.g. Alt+Arrow for browser back/forward) to the browser.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'ArrowLeft') step(-1)
    else if (event.key === 'ArrowRight') step(1)
    else return
    event.preventDefault()
  }

  return (
    <section className="gallery" aria-label="Photo gallery" tabIndex={0} onKeyDown={onKeyDown}>
      <div className="gallery__stage">
        <img
          className="gallery__image"
          src={images[index]}
          alt={`${name}, photo ${index + 1} of ${count}`}
          width={800}
          height={600}
        />
        <button type="button" className="gallery__nav gallery__nav--prev" aria-label="Previous photo" onClick={() => step(-1)}>
          <span aria-hidden="true">‹</span>
        </button>
        <button type="button" className="gallery__nav gallery__nav--next" aria-label="Next photo" onClick={() => step(1)}>
          <span aria-hidden="true">›</span>
        </button>
        <p className="gallery__counter" aria-live="polite">
          {index + 1} / {count}
        </p>
      </div>
      <ul className="gallery__thumbs">
        {images.map((src, i) => (
          <li key={i}>
            <button
              type="button"
              className="gallery__thumb"
              aria-label={`Show photo ${i + 1} of ${count}`}
              aria-current={i === index ? 'true' : undefined}
              onClick={() => setIndex(i)}
            >
              <img src={src} alt="" loading="lazy" width={160} height={120} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
